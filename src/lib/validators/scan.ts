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
