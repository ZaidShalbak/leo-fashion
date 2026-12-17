import { z } from "zod";

import { isValidBarcode, normalizeBarcode } from "@/lib/barcode";

// The schema normalizes first (Arabic-Indic digits → ASCII, whitespace
// stripped, upper-cased) and only then checks the shape, so "٥٧١٤ 8172"
// and "57148172" are the same barcode everywhere.
export const barcodeField = z
  .string()
  .max(200)
  .transform(normalizeBarcode)
  .refine(isValidBarcode, "Invalid barcode");

export const assignBarcodeSchema = z.object({
  variantId: z.string().cuid(),
  barcode: barcodeField,
});
export type AssignBarcodeInput = z.input<typeof assignBarcodeSchema>;

export const clearBarcodeSchema = z.object({
  variantId: z.string().cuid(),
});
export type ClearBarcodeInput = z.input<typeof clearBarcodeSchema>;

export const lookupBarcodeSchema = z.object({
  barcode: barcodeField,
});
export type LookupBarcodeInput = z.input<typeof lookupBarcodeSchema>;
