"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { db } from "@/server/db";
import { findVariantIdByBarcode } from "@/server/barcodeLookup";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { hasArabicLetters, isValidBarcode, normalizeBarcode } from "@/lib/barcode";
import { normalizeSize, ONE_SIZE } from "@/lib/sizes";
import { fillMissingSku } from "@/server/sku";
import { localize } from "@/lib/localizedContent";
import { stockAfterCount } from "@/lib/stockCount";
import { lookupBarcodeSchema } from "@/lib/validators/barcode";
import {
  applyStockCountSchema,
  finishSplitSchema,
  searchProductsForLinkSchema,
  splitToSizeSchema,
  type ApplyStockCountInput,
  type FinishSplitInput,
  type SplitToSizeInput,
} from "@/lib/validators/scan";

// The phone scanner page (/admin/scan): stock checks, linking barcodes and
// stock counts. Error codes are translated on the page (AdminScan).

export type ScanProduct = {
  productId: string;
  title: string;
  imageUrl: string | null;
  variants: {
    variantId: string;
    size: string;
    color: string;
    stock: number;
    priceCents: number;
    barcode: string | null;
  }[];
};

export type ScanLookupResult =
  | { success: true; variantId: string; product: ScanProduct }
  | { success: false; code: "invalid" | "arabicKeyboard" | "notFound"; barcode?: string };

const productInclude = {
  images: { orderBy: { position: "asc" as const }, select: { url: true, color: true } },
  variants: { orderBy: [{ size: "asc" as const }, { color: "asc" as const }] },
};

type ProductWithVariants = Awaited<
  ReturnType<typeof db.product.findFirstOrThrow<{ include: typeof productInclude }>>
>;

function toScanProduct(product: ProductWithVariants, locale: string, color?: string): ScanProduct {
  const image =
    (color ? product.images.find((i) => i.color === color) : undefined) ?? product.images[0] ?? null;
  return {
    productId: product.id,
    title: localize(product.title, product.titleAr, locale),
    imageUrl: image?.url ?? null,
    variants: product.variants.map((v) => ({
      variantId: v.id,
      size: v.size,
      color: v.color,
      stock: v.inventoryQuantity,
      priceCents: v.priceOverrideCents ?? product.basePriceCents,
      barcode: v.barcode,
    })),
  };
}

/**
 * A scanned code → the item it's linked to, with every size and color of
 * that product and their live stock.
 */
export async function scanLookup(barcode: string): Promise<ScanLookupResult> {
  await requireStaff();
  const parsed = lookupBarcodeSchema.safeParse({ barcode });
  if (!parsed.success) {
    return { success: false, code: hasArabicLetters(barcode) ? "arabicKeyboard" : "invalid" };
  }

  const variantId = await findVariantIdByBarcode(parsed.data.barcode);
  const variant = variantId
    ? await db.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, color: true, product: { include: productInclude } },
      })
    : null;
  if (!variant) return { success: false, code: "notFound", barcode: parsed.data.barcode };

  const locale = await getLocale();
  return { success: true, variantId: variant.id, product: toScanProduct(variant.product, locale, variant.color) };
}

/** Products matching a search, for linking an unknown barcode to a size and color. */
export async function searchProductsForLink(query: string): Promise<ScanProduct[]> {
  await requireStaff();
  const parsed = searchProductsForLinkSchema.safeParse({ query });
  if (!parsed.success) return [];
  const q = parsed.data.query;

  const products = await db.product.findMany({
    where: {
      variants: { some: {} },
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { titleAr: { contains: q, mode: "insensitive" } },
        { brand: { name: { contains: q, mode: "insensitive" } } },
        { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
      ],
    },
    orderBy: { title: "asc" },
    take: 20,
    include: productInclude,
  });
  const locale = await getLocale();
  return products.map((product) => toScanProduct(product, locale));
}

export type ApplyStockCountResult =
  | { success: true; changed: number }
  | { success: false; code: "invalid" | "notFound" };

/**
 * Applies a finished stock count. Each item's stock becomes what was
 * counted, plus whatever sold or came back since it was first scanned
 * (see stockAfterCount), so a sale during the count isn't wiped out.
 * Every change is a normal stock adjustment in the audit log, with the
 * reason "Stock count".
 */
export async function applyStockCount(input: ApplyStockCountInput): Promise<ApplyStockCountResult> {
  const user = await requireStaff();
  const parsed = applyStockCountSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { lines } = parsed.data;

  const changed = await db.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) } },
      select: { id: true },
    });
    if (variants.length !== lines.length) return null;

    let count = 0;
    for (const line of lines) {
      // Lock the row so a sale can't slip in between reading and writing.
      const [row] = await tx.$queryRaw<{ inventoryQuantity: number }[]>`
        SELECT "inventoryQuantity" FROM "ProductVariant" WHERE id = ${line.variantId} FOR UPDATE`;
      const current = row!.inventoryQuantity;
      const next = stockAfterCount(line.counted, line.baseline, current);
      if (next === current) continue;

      await tx.productVariant.update({
        where: { id: line.variantId },
        data: { inventoryQuantity: next },
      });
      await logAudit(
        {
          actorUserId: user.id,
          action: "inventory.adjust",
          targetType: "ProductVariant",
          targetId: line.variantId,
          metadata: {
            delta: next - current,
            reason: "Stock count",
            previousQuantity: current,
            newQuantity: next,
            counted: line.counted,
          },
        },
        tx
      );
      count += 1;
    }
    return count;
  });

  if (changed === null) return { success: false, code: "notFound" };
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  return { success: true, changed };
}

// ── Split sizes ──────────────────────────────────────────────────────────
// Items imported from the old POS have one "One size" variant per colour,
// holding every size's stock and every size's tag barcode. Splitting gives
// each tag its real size: staff scan a tag, pick the size printed on it and
// enter how many of that size are on the rail.

export type SplitResult =
  | { success: true; variantId: string; product: ScanProduct }
  | {
      success: false;
      code: "invalid" | "arabicKeyboard" | "notFound" | "sizeInvalid" | "inCart" | "notSplit";
    };

async function scanProductFor(variantId: string): Promise<{ variantId: string; product: ScanProduct } | null> {
  const variant = await db.productVariant.findUnique({
    where: { id: variantId },
    select: { id: true, color: true, product: { include: productInclude } },
  });
  if (!variant) return null;
  const locale = await getLocale();
  return { variantId: variant.id, product: toScanProduct(variant.product, locale, variant.color) };
}

/**
 * One scanned tag → its real size. The size is created for the tag's
 * colour if it doesn't exist (with an automatic SKU and the same price and
 * cost), the tag's barcode moves onto it, and its stock becomes the count
 * entered. Pieces are taken out of the colour's "One size" stock as they
 * get a size, never below 0. Every stock change is an "inventory.adjust"
 * audit entry with the reason "Split sizes".
 */
export async function splitToSize(input: SplitToSizeInput): Promise<SplitResult> {
  const user = await requireStaff();
  const parsed = splitToSizeSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  if (hasArabicLetters(parsed.data.barcode)) return { success: false, code: "arabicKeyboard" };
  const code = normalizeBarcode(parsed.data.barcode);
  if (!isValidBarcode(code)) return { success: false, code: "invalid" };
  const size = normalizeSize(parsed.data.size);
  if (!size || size.toLowerCase() === ONE_SIZE.toLowerCase()) return { success: false, code: "sizeInvalid" };
  const quantity = parsed.data.quantity;

  const scannedId = await findVariantIdByBarcode(code);
  if (!scannedId) return { success: false, code: "notFound" };

  const targetId = await db.$transaction(async (tx) => {
    const scanned = await tx.productVariant.findUnique({
      where: { id: scannedId },
      include: { product: { select: { id: true, brand: { select: { name: true } } } } },
    });
    if (!scanned) return null;
    const { productId, color } = scanned;

    // Lock this colour's rows so a sale can't change them mid-split.
    await tx.$queryRaw`
      SELECT id FROM "ProductVariant" WHERE "productId" = ${productId} AND color = ${color} FOR UPDATE`;
    const siblings = await tx.productVariant.findMany({ where: { productId, color } });
    const source = siblings.find((v) => v.size === ONE_SIZE) ?? null;
    let target = siblings.find((v) => v.size === size) ?? null;

    if (!target) {
      const template = source ?? scanned;
      const { sku } = await fillMissingSku(tx, {
        productId,
        brandName: scanned.product.brand?.name,
        variant: { sku: null, size, color },
      });
      target = await tx.productVariant.create({
        data: {
          productId,
          size,
          color,
          sku,
          priceOverrideCents: template.priceOverrideCents,
          costCents: template.costCents,
          inventoryQuantity: 0,
        },
      });
    }

    // Stock: the target becomes the count; what it gained comes out of
    // "One size" (as far as there is any).
    const previous = target.inventoryQuantity;
    const gained = quantity - previous;
    const changes: { id: string; from: number; to: number }[] = [];
    if (quantity !== previous) changes.push({ id: target.id, from: previous, to: quantity });
    if (source && source.id !== target.id && gained > 0 && source.inventoryQuantity > 0) {
      const taken = Math.min(gained, source.inventoryQuantity);
      changes.push({ id: source.id, from: source.inventoryQuantity, to: source.inventoryQuantity - taken });
    }
    for (const change of changes) {
      await tx.productVariant.update({ where: { id: change.id }, data: { inventoryQuantity: change.to } });
      await logAudit(
        {
          actorUserId: user.id,
          action: "inventory.adjust",
          targetType: "ProductVariant",
          targetId: change.id,
          metadata: {
            delta: change.to - change.from,
            reason: "Split sizes",
            previousQuantity: change.from,
            newQuantity: change.to,
          },
        },
        tx
      );
    }

    // Barcode: move the scanned tag onto the target (main barcode if free,
    // otherwise an extra one).
    const onTarget =
      target.barcode === code ||
      (await tx.variantBarcode.count({ where: { variantId: target.id, barcode: code } })) > 0;
    if (!onTarget) {
      if (scanned.barcode === code) {
        await tx.productVariant.update({ where: { id: scanned.id }, data: { barcode: null } });
      } else {
        await tx.variantBarcode.deleteMany({ where: { barcode: code } });
      }
      if (!target.barcode) {
        await tx.productVariant.update({ where: { id: target.id }, data: { barcode: code } });
      } else {
        await tx.variantBarcode.create({ data: { variantId: target.id, barcode: code } });
      }
      await logAudit(
        {
          actorUserId: user.id,
          action: "variant.barcode.move",
          targetType: "ProductVariant",
          targetId: target.id,
          metadata: { barcode: code, fromVariantId: scanned.id, reason: "Split sizes" },
        },
        tx
      );
    }
    return target.id;
  });

  if (!targetId) return { success: false, code: "notFound" };
  const result = await scanProductFor(targetId);
  if (!result) return { success: false, code: "notFound" };
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  return { success: true, ...result };
}

/**
 * Finishes splitting a colour: removes its "One size" once at least one
 * real size exists. Pieces still left on it weren't found during the split
 * and are written off (an audit entry records how many); tags still on it
 * stop scanning until linked again.
 */
export async function finishSplit(input: FinishSplitInput): Promise<SplitResult> {
  const user = await requireStaff();
  const parsed = finishSplitSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };

  const oneSize = await db.productVariant.findUnique({ where: { id: parsed.data.variantId } });
  if (!oneSize) return { success: false, code: "notFound" };
  const other = await db.productVariant.findFirst({
    where: { productId: oneSize.productId, color: oneSize.color, size: { not: ONE_SIZE } },
    select: { id: true },
  });
  if (oneSize.size !== ONE_SIZE || !other) return { success: false, code: "notSplit" };
  if ((await db.cartItem.count({ where: { variantId: oneSize.id } })) > 0) {
    return { success: false, code: "inCart" };
  }

  await db.$transaction(async (tx) => {
    await logAudit(
      {
        actorUserId: user.id,
        action: "inventory.adjust",
        targetType: "ProductVariant",
        targetId: oneSize.id,
        metadata: {
          delta: -oneSize.inventoryQuantity,
          reason: "Split sizes finished",
          previousQuantity: oneSize.inventoryQuantity,
          newQuantity: 0,
          removedVariant: `${oneSize.size} / ${oneSize.color}`,
        },
      },
      tx
    );
    await tx.productVariant.delete({ where: { id: oneSize.id } });
  });

  const result = await scanProductFor(other.id);
  if (!result) return { success: false, code: "notFound" };
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  return { success: true, ...result };
}
