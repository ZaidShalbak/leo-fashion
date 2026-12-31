"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/server/db";
import { findVariantIdByBarcode } from "@/server/barcodeLookup";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { hasArabicLetters } from "@/lib/barcode";
import {
  assignBarcodeSchema,
  clearBarcodeSchema,
  lookupBarcodeSchema,
  removeExtraBarcodeSchema,
  type AssignBarcodeInput,
  type RemoveExtraBarcodeInput,
  type ClearBarcodeInput,
  type LookupBarcodeInput,
} from "@/lib/validators/barcode";

// Unlike most admin actions (which return an English `error` string), these
// return an error *code*: the barcode screen is used at the counter in
// Arabic as well as English, so the client turns each code into a
// translated message (messages/*.json → AdminBarcodes).
export type BarcodeErrorCode = "invalid" | "arabicKeyboard" | "notFound" | "taken";

export type BarcodeVariantSummary = {
  variantId: string;
  productId: string;
  productTitle: string;
  size: string;
  color: string;
  sku: string;
  barcode: string;
  priceCents: number;
  inventoryQuantity: number;
  imageUrl: string | null;
};

export type BarcodeActionResult =
  | { success: true; barcode: string | null }
  | {
      success: false;
      code: BarcodeErrorCode;
      takenBy?: { productTitle: string; size: string; color: string };
    };

export type LookupBarcodeResult =
  | { success: true; variant: BarcodeVariantSummary }
  | { success: false; code: BarcodeErrorCode; barcode?: string };

function invalidCode(raw: unknown): BarcodeErrorCode {
  return typeof raw === "string" && hasArabicLetters(raw) ? "arabicKeyboard" : "invalid";
}

/**
 * Links a barcode to one variant (size + color). Re-linking the same code
 * to the same variant is a no-op success; a code already on a *different*
 * variant is refused with that variant's details, so staff can see which
 * item it's on instead of silently moving it.
 */
export async function assignBarcode(input: AssignBarcodeInput): Promise<BarcodeActionResult> {
  const admin = await requireStaff();

  const parsed = assignBarcodeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: invalidCode(input?.barcode) };
  }
  const { variantId, barcode } = parsed.data;

  const variant = await db.productVariant.findUnique({ where: { id: variantId } });
  if (!variant) return { success: false, code: "notFound" };
  if (variant.barcode === barcode) return { success: true, barcode };

  const holderId = await findVariantIdByBarcode(barcode);
  const holder = holderId
    ? await db.productVariant.findUnique({
        where: { id: holderId },
        include: { product: { select: { title: true } } },
      })
    : null;
  if (holder && holder.id !== variantId) {
    return {
      success: false,
      code: "taken",
      takenBy: { productTitle: holder.product.title, size: holder.size, color: holder.color },
    };
  }

  try {
    await db.$transaction([
      // Already one of this variant's extra barcodes: it becomes the main one.
      db.variantBarcode.deleteMany({ where: { barcode, variantId } }),
      db.productVariant.update({ where: { id: variantId }, data: { barcode } }),
    ]);
  } catch (error) {
    // Lost a race with another assignment of the same code between the
    // check above and this write: the unique index is the real guard.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return { success: false, code: "taken" };
    }
    throw error;
  }

  await logAudit({
    actorUserId: admin.id,
    action: "variant.barcode.assign",
    targetType: "ProductVariant",
    targetId: variantId,
    metadata: { barcode, previousBarcode: variant.barcode },
  });

  revalidatePath("/admin/barcodes");
  return { success: true, barcode };
}

/** Removes a variant's barcode (e.g. it was linked to the wrong size). */
/**
 * Removes one extra barcode (VariantBarcode) from a variant, so that tag no
 * longer finds the item. Imported items carry these besides their main
 * barcode; clearing the main one alone leaves them in place.
 */
export async function removeExtraBarcode(input: RemoveExtraBarcodeInput): Promise<BarcodeActionResult> {
  const admin = await requireStaff();

  const parsed = removeExtraBarcodeSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { variantId, barcode } = parsed.data;

  const removed = await db.variantBarcode.deleteMany({ where: { variantId, barcode } });
  if (removed.count === 0) return { success: false, code: "notFound" };

  await logAudit({
    actorUserId: admin.id,
    action: "variant.barcode.extra.remove",
    targetType: "ProductVariant",
    targetId: variantId,
    metadata: { barcode },
  });

  revalidatePath("/admin/barcodes");
  return { success: true, barcode: null };
}

export async function clearBarcode(input: ClearBarcodeInput): Promise<BarcodeActionResult> {
  const admin = await requireStaff();

  const parsed = clearBarcodeSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "notFound" };
  const { variantId } = parsed.data;

  const variant = await db.productVariant.findUnique({ where: { id: variantId } });
  if (!variant) return { success: false, code: "notFound" };
  if (variant.barcode === null) return { success: true, barcode: null };

  await db.productVariant.update({ where: { id: variantId }, data: { barcode: null } });

  await logAudit({
    actorUserId: admin.id,
    action: "variant.barcode.clear",
    targetType: "ProductVariant",
    targetId: variantId,
    metadata: { previousBarcode: variant.barcode },
  });

  revalidatePath("/admin/barcodes");
  return { success: true, barcode: null };
}

/**
 * Resolves a scanned barcode to its variant, with live price and stock read
 * from the database. Read-only. The same lookup the in-store sale screen
 * and phone stock checks will use.
 */
export async function lookupBarcode(input: LookupBarcodeInput): Promise<LookupBarcodeResult> {
  await requireStaff();

  const parsed = lookupBarcodeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: invalidCode(input?.barcode) };
  }
  const { barcode } = parsed.data;

  const variantId = await findVariantIdByBarcode(barcode);
  const variant = variantId
    ? await db.productVariant.findUnique({
        where: { id: variantId },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              basePriceCents: true,
              images: { orderBy: { position: "asc" }, select: { url: true, color: true } },
            },
          },
        },
      })
    : null;
  if (!variant) return { success: false, code: "notFound", barcode };

  const images = variant.product.images;
  const image = images.find((i) => i.color === variant.color) ?? images[0] ?? null;

  return {
    success: true,
    variant: {
      variantId: variant.id,
      productId: variant.product.id,
      productTitle: variant.product.title,
      size: variant.size,
      color: variant.color,
      sku: variant.sku,
      barcode,
      priceCents: variant.priceOverrideCents ?? variant.product.basePriceCents,
      inventoryQuantity: variant.inventoryQuantity,
      imageUrl: image?.url ?? null,
    },
  };
}
