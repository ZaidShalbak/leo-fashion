"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";

import { db } from "@/server/db";
import { requireAdmin } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { fillMissingSku, fillMissingSkus } from "@/server/sku";
import { hasArabicLetters, isValidBarcode, normalizeBarcode } from "@/lib/barcode";
import {
  productSchema,
  productUpdateSchema,
  productVariantSchema,
  type ProductInput,
  type ProductUpdateInput,
} from "@/lib/validators/product";

export type ActionResult = { success: true } | { success: false; error: string };

export type CreateProductResult =
  | { success: true; productId: string }
  | {
      success: false;
      error: string;
      /** Set for barcode problems, so the form can show a translated message. */
      errorCode?: "barcodeInvalid" | "barcodeArabic" | "barcodeTaken" | "barcodeDuplicate";
      barcode?: string;
    };

/**
 * Creates a product with its initial variants (stock, optional barcodes)
 * and collection memberships, and returns its id. The form then uploads
 * the photos (src/server/actions/admin/images.ts) and opens the edit page.
 * A taken slug gets -2, -3, ... rather than failing. Variant *changes* after this point
 * go through addProductVariant/updateProductVariant/removeProductVariant
 * below, not through updateProduct, so there's exactly one code path that
 * decides how to reconcile a variant list.
 */
export async function createProduct(input: ProductInput): Promise<CreateProductResult> {
  const admin = await requireAdmin();

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid product." };
  }
  const { collectionIds, variants: rawVariants, ...productFields } = parsed.data;

  // Barcodes: same normalization and rules as the Barcodes page.
  const seen = new Set<string>();
  const variants: (typeof rawVariants)[number][] = [];
  for (const variant of rawVariants) {
    if (!variant.barcode) {
      variants.push({ ...variant, barcode: undefined });
      continue;
    }
    if (hasArabicLetters(variant.barcode)) {
      return {
        success: false,
        error: "Switch the keyboard to English and scan again.",
        errorCode: "barcodeArabic",
        barcode: variant.barcode,
      };
    }
    const barcode = normalizeBarcode(variant.barcode);
    if (!isValidBarcode(barcode)) {
      return {
        success: false,
        error: "That doesn't look like a barcode.",
        errorCode: "barcodeInvalid",
        barcode,
      };
    }
    if (seen.has(barcode)) {
      return {
        success: false,
        error: "The same barcode is on two sizes/colours.",
        errorCode: "barcodeDuplicate",
        barcode,
      };
    }
    seen.add(barcode);
    variants.push({ ...variant, barcode });
  }
  if (seen.size > 0) {
    const taken =
      (await db.productVariant.findFirst({
        where: { barcode: { in: [...seen] } },
        select: { barcode: true },
      })) ??
      (await db.variantBarcode.findFirst({
        where: { barcode: { in: [...seen] } },
        select: { barcode: true },
      }));
    if (taken?.barcode) {
      return {
        success: false,
        error: "That barcode is already linked to another item.",
        errorCode: "barcodeTaken",
        barcode: taken.barcode,
      };
    }
  }

  let product: { id: string };
  try {
    product = await db.$transaction(async (tx) => {
      const slug = await freeSlug(tx, productFields.slug);
      const created = await tx.product.create({
        data: {
          ...productFields,
          slug,
          collections: { create: collectionIds.map((collectionId) => ({ collectionId })) },
        },
        include: { brand: { select: { name: true } } },
      });
      // SKUs left blank get an automatic one, which needs the product's id.
      const withSkus = await fillMissingSkus(tx, {
        productId: created.id,
        brandName: created.brand?.name,
        variants,
      });
      await tx.productVariant.createMany({
        data: withSkus.map((v) => ({ ...v, productId: created.id })),
      });
      return created;
    });
  } catch (error) {
    return { success: false, error: friendlyDbError(error) } as const;
  }

  await logAudit({
    actorUserId: admin.id,
    action: "product.create",
    targetType: "Product",
    targetId: product.id,
    metadata: { title: productFields.title },
  });

  revalidatePath("/admin/products");
  return { success: true, productId: product.id };
}

/** The slug itself, or slug-2, slug-3, ... if it's taken. */
async function freeSlug(tx: Prisma.TransactionClient, slug: string): Promise<string> {
  const existing = await tx.product.findMany({
    where: { slug: { startsWith: slug } },
    select: { slug: true },
  });
  const taken = new Set(existing.map((p) => p.slug));
  if (!taken.has(slug)) return slug;
  for (let n = 2; ; n++) {
    if (!taken.has(`${slug}-${n}`)) return `${slug}-${n}`;
  }
}

/** Updates a product's own fields and collection memberships — not its variants. */
export async function updateProduct(input: ProductUpdateInput): Promise<ActionResult> {
  const admin = await requireAdmin();

  const parsed = productUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid product." };
  }
  const { id, collectionIds, variants: _variants, ...fields } = parsed.data;
  void _variants; // intentionally ignored — see createProduct's comment

  try {
    await db.product.update({
      where: { id },
      data: {
        ...fields,
        ...(collectionIds !== undefined
          ? {
              collections: {
                deleteMany: {},
                create: collectionIds.map((collectionId) => ({ collectionId })),
              },
            }
          : {}),
      },
    });
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "product.update",
    targetType: "Product",
    targetId: id,
    metadata: fields,
  });

  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${id}/edit`);
  return { success: true };
}

const setProductStatusSchema = z.object({
  productId: z.string().cuid(),
  status: z.enum(["draft", "active", "archived"]),
});

export async function setProductStatus(
  input: z.infer<typeof setProductStatusSchema>
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = setProductStatusSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid request." };

  await db.product.update({
    where: { id: parsed.data.productId },
    data: { status: parsed.data.status },
  });

  await logAudit({
    actorUserId: admin.id,
    action: "product.status_update",
    targetType: "Product",
    targetId: parsed.data.productId,
    metadata: { status: parsed.data.status },
  });

  revalidatePath("/admin/products");
  return { success: true };
}

/**
 * Hard-deletes a product. Variants, images, and collection memberships
 * cascade automatically (ON DELETE CASCADE — see schema). OrderItem keeps
 * its historical snapshot via ON DELETE SET NULL, so past orders are
 * unaffected. CartItem has no cascade/set-null (ON DELETE RESTRICT — a
 * deliberate "don't silently vanish something someone has in their cart"
 * guard), so deleting a product that's currently in any cart fails with a
 * friendly error instead of the delete just going through; that's the
 * expected outcome, not a bug — ask the admin to wait for the cart to
 * clear (or archive the product instead) rather than deleting under it.
 */
const deleteProductSchema = z.object({ productId: z.string().cuid() });

export async function deleteProduct(
  input: z.infer<typeof deleteProductSchema>
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = deleteProductSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid request." };

  let title: string;
  try {
    const deleted = await db.product.delete({ where: { id: parsed.data.productId } });
    title = deleted.title;
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "product.delete",
    targetType: "Product",
    targetId: parsed.data.productId,
    metadata: { title },
  });

  revalidatePath("/admin/products");
  return { success: true };
}

const duplicateProductSchema = z.object({ productId: z.string().cuid() });

/**
 * Clones a product as a starting point for a new listing — variants,
 * collection memberships, and image references all copy over, but the
 * result always lands as `draft` (never accidentally goes live as a
 * second copy of something already selling) with fresh stock at 0 (a
 * duplicate isn't the same physical inventory as the original — an admin
 * restocks it deliberately via Inventory once it's ready, same as any new
 * product). The slug gets a timestamp suffix to stay unique; variants get
 * fresh automatic SKUs (src/server/sku.ts).
 */
export async function duplicateProduct(
  input: z.infer<typeof duplicateProductSchema>
): Promise<ActionResult & { newProductId?: string }> {
  const admin = await requireAdmin();
  const parsed = duplicateProductSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid request." };

  const original = await db.product.findUnique({
    where: { id: parsed.data.productId },
    include: { variants: true, images: true, collections: true },
  });
  if (!original) return { success: false, error: "Product not found." };

  const suffix = Date.now();
  let newProduct: { id: string; title: string };
  try {
    newProduct = await db.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          title: `${original.title} (Copy)`,
          titleAr: original.titleAr ? `${original.titleAr} (نسخة)` : null,
          slug: `${original.slug}-copy-${suffix}`,
          description: original.description,
          descriptionAr: original.descriptionAr,
          basePriceCents: original.basePriceCents,
          status: "draft",
          brandId: original.brandId,
          collections: {
            create: original.collections.map((c) => ({ collectionId: c.collectionId })),
          },
          images: {
            create: original.images.map((img) => ({
              url: img.url,
              altText: img.altText,
              position: img.position,
              color: img.color,
            })),
          },
        },
        include: { brand: { select: { name: true } } },
      });
      // The copy gets its own automatic SKUs (a new product number).
      const withSkus = await fillMissingSkus(tx, {
        productId: created.id,
        brandName: created.brand?.name,
        variants: original.variants.map((v) => ({
          size: v.size,
          color: v.color,
          priceOverrideCents: v.priceOverrideCents,
          costCents: v.costCents,
          inventoryQuantity: 0,
        })),
      });
      await tx.productVariant.createMany({
        data: withSkus.map((v) => ({ ...v, productId: created.id })),
      });
      return created;
    });
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "product.duplicate",
    targetType: "Product",
    targetId: newProduct.id,
    metadata: { sourceProductId: original.id, title: newProduct.title },
  });

  revalidatePath("/admin/products");
  return { success: true, newProductId: newProduct.id };
}

const addVariantSchema = productVariantSchema.omit({ barcode: true }).extend({ productId: z.string().cuid() });

export async function addProductVariant(
  input: z.infer<typeof addVariantSchema>
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = addVariantSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid variant." };
  }
  const { productId, ...variantFields } = parsed.data;

  let variant: { id: string; sku: string };
  try {
    variant = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { brand: { select: { name: true } } },
      });
      const withSku = await fillMissingSku(tx, {
        productId,
        brandName: product?.brand?.name,
        variant: variantFields,
      });
      return tx.productVariant.create({ data: { productId, ...withSku } });
    });
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "variant.create",
    targetType: "ProductVariant",
    targetId: variant.id,
    metadata: { productId, sku: variant.sku },
  });

  revalidatePath(`/admin/products/${productId}/edit`);
  return { success: true };
}

const updateVariantSchema = productVariantSchema
  .omit({ inventoryQuantity: true, barcode: true })
  .extend({ variantId: z.string().cuid() });

export async function updateProductVariant(
  input: z.infer<typeof updateVariantSchema>
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = updateVariantSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid variant." };
  }
  const { variantId, ...fields } = parsed.data;

  let productId: string;
  try {
    const updated = await db.$transaction(async (tx) => {
      const current = await tx.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: { productId: true, product: { select: { brand: { select: { name: true } } } } },
      });
      // A cleared SKU means "make one for me" (from the new size/colour).
      const withSku = await fillMissingSku(tx, {
        productId: current.productId,
        brandName: current.product.brand?.name,
        variant: fields,
      });
      return tx.productVariant.update({ where: { id: variantId }, data: withSku });
    });
    productId = updated.productId;
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "variant.update",
    targetType: "ProductVariant",
    targetId: variantId,
    metadata: fields,
  });

  revalidatePath(`/admin/products/${productId}/edit`);
  return { success: true };
}

const removeVariantSchema = z.object({ variantId: z.string().cuid() });

export async function removeProductVariant(
  input: z.infer<typeof removeVariantSchema>
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = removeVariantSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid request." };

  let productId: string;
  try {
    const deleted = await db.productVariant.delete({ where: { id: parsed.data.variantId } });
    productId = deleted.productId;
  } catch (error) {
    return { success: false, error: friendlyDbError(error) };
  }

  await logAudit({
    actorUserId: admin.id,
    action: "variant.delete",
    targetType: "ProductVariant",
    targetId: parsed.data.variantId,
    metadata: {},
  });

  revalidatePath(`/admin/products/${productId}/edit`);
  return { success: true };
}

/** Maps common Prisma errors to messages an admin can act on. */
function friendlyDbError(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as Prisma.PrismaClientKnownRequestError).code
  ) {
    const code = (error as Prisma.PrismaClientKnownRequestError).code;
    if (code === "P2002") return "That value is already in use (e.g. a duplicate SKU or slug).";
    if (code === "P2003" || code === "P2014") {
      return "Can't remove this — it's still referenced by an existing cart or order.";
    }
  }
  throw error;
}
