import { z } from "zod";

export const searchProductsForLinkSchema = z.object({
  query: z.string().trim().min(1).max(100),
});

export const applyStockCountSchema = z.object({
  lines: z
    .array(
      z.object({
        variantId: z.string().cuid(),
        counted: z.number().int().min(0).max(100_000),
        // Website stock when the item was first scanned (or listed for review).
        baseline: z.number().int().min(0).max(1_000_000),
      })
    )
    .min(1)
    .max(2000)
    .refine((lines) => new Set(lines.map((l) => l.variantId)).size === lines.length, {
      message: "Each item can appear once.",
    }),
});

export type ApplyStockCountInput = z.input<typeof applyStockCountSchema>;

export const splitToSizeSchema = z.object({
  // A scanned tag; normalized like every barcode (see src/lib/barcode.ts).
  barcode: z.string().trim().min(1).max(64),
  size: z.string().trim().min(1).max(20),
  quantity: z.number().int().min(0).max(10_000),
});

export const finishSplitSchema = z.object({
  variantId: z.string().cuid(),
});

export type SplitToSizeInput = z.input<typeof splitToSizeSchema>;
export type FinishSplitInput = z.input<typeof finishSplitSchema>;
