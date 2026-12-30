import { z } from "zod";

export const recordCreditPaymentSchema = z.object({
  orderId: z.string().cuid(),
  amountCents: z.number().int().min(1).max(100_000_00),
  method: z.enum(["cash", "card"]),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type RecordCreditPaymentInput = z.input<typeof recordCreditPaymentSchema>;
