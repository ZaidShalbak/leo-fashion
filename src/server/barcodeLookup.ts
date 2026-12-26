import { db } from "@/server/db";

/**
 * The variant a (normalized) barcode belongs to: its main barcode first,
 * then the extra barcodes brought over from the old POS (VariantBarcode).
 */
export async function findVariantIdByBarcode(barcode: string): Promise<string | null> {
  const main = await db.productVariant.findUnique({ where: { barcode }, select: { id: true } });
  if (main) return main.id;
  const extra = await db.variantBarcode.findUnique({ where: { barcode }, select: { variantId: true } });
  return extra?.variantId ?? null;
}
