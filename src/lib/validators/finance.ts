import { z } from "zod";

import { isBusinessDate } from "@/lib/businessDay";

const businessDate = z.string().refine(isBusinessDate, { message: "Invalid date." });
// Up to ₪1,000,000 in agorot.
const amountCents = z.number().int().min(0).max(100_000_000);
const positiveCents = amountCents.refine((v) => v > 0, { message: "Amount must be above 0." });
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const PAYOUT_METHODS = ["cash", "card", "transfer"] as const;
export const EXPENSE_CATEGORIES = [
  "rent",
  "utilities",
  "salaries",
  "transport",
  "packaging",
  "other",
] as const;

const payoutMethod = z.enum(PAYOUT_METHODS);

export const supplierSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: optionalText(40),
  notes: optionalText(1000),
});

export const supplierUpdateSchema = supplierSchema.extend({ id: z.string().cuid() });

export const purchaseSchema = z
  .object({
    supplierId: z.string().cuid(),
    purchaseDate: businessDate,
    lines: z
      .array(
        z.object({
          variantId: z.string().cuid(),
          quantity: z.number().int().min(1).max(10_000),
          unitCostCents: amountCents,
        })
      )
      .min(1)
      .max(500),
    paidCents: amountCents,
    paidMethod: payoutMethod.optional(),
    note: optionalText(500),
  })
  .refine((v) => new Set(v.lines.map((l) => l.variantId)).size === v.lines.length, {
    message: "Each item can appear only once.",
  })
  .refine((v) => v.paidCents === 0 || v.paidMethod !== undefined, {
    message: "Choose how it was paid.",
  });

export const supplierPaymentSchema = z.object({
  supplierId: z.string().cuid(),
  amountCents: positiveCents,
  method: payoutMethod,
  paidDate: businessDate,
  note: optionalText(500),
});

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amountCents: positiveCents,
  method: payoutMethod,
  expenseDate: businessDate,
  note: optionalText(500),
});

export type SupplierInput = z.input<typeof supplierSchema>;
export type SupplierUpdateInput = z.input<typeof supplierUpdateSchema>;
export type PurchaseInput = z.input<typeof purchaseSchema>;
export type SupplierPaymentInput = z.input<typeof supplierPaymentSchema>;
export type ExpenseInput = z.input<typeof expenseSchema>;
