import { z } from "zod";

export const findSaleForReturnSchema = z.object({
  code: z.string().trim().min(1).max(64),
});

export const createReturnSchema = z.object({
  orderId: z.string().cuid(),
  lines: z
    .array(
      z.object({
        orderItemId: z.string().cuid(),
        quantity: z.number().int().min(1).max(999),
        // false: damaged, kept out of stock.
        restock: z.boolean(),
      })
    )
    .min(1)
    .max(100)
    .refine((lines) => new Set(lines.map((l) => l.orderItemId)).size === lines.length, {
      message: "Each item can appear once.",
    }),
  refundMethod: z.enum(["cash", "card"]),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export type CreateReturnInput = z.input<typeof createReturnSchema>;
