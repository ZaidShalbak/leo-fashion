import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const inStoreSaleSchema = z
  .object({
    lines: z
      .array(
        z.object({
          variantId: z.string().cuid(),
          quantity: z.number().int().min(1).max(99),
        })
      )
      .min(1)
      .max(100),
    // Any whole percentage the staff member enters at the counter.
    discountPercent: z.number().int().min(0).max(100).default(0),
    // Or a discount in agorot (e.g. ₪130 off ₪980 to make it ₪850). When
    // given, it replaces discountPercent; the staff limit still applies as a
    // percentage of the subtotal (see maxDiscountCents).
    discountAmountCents: z.number().int().min(1).max(100_000_00).optional(),
    // credit (دين): paid later. Needs the customer's name and phone; what is
    // paid at the counter, if anything, is creditPaidCents in creditPaidMethod.
    paymentMethod: z.enum(["cash", "card", "credit"]),
    creditPaidCents: z.number().int().min(0).max(100_000_00).optional(),
    creditPaidMethod: z.enum(["cash", "card"]).optional(),
    // Cash handed over, in agorot. Optional even for cash (staff may skip
    // it); ignored for card.
    cashReceivedCents: z.number().int().min(0).max(100_000_00).optional(),
    customerName: optionalText(100),
    customerPhone: optionalText(30),
    locale: z.enum(["en", "ar"]).optional(),
  })
  .refine(
    (sale) =>
      sale.paymentMethod !== "credit" ||
      (sale.customerName !== undefined && (sale.customerPhone ?? "").replace(/\D/g, "").length >= 7),
    { message: "A credit sale needs the customer's name and phone.", path: ["customerPhone"] }
  );

export type InStoreSaleInput = z.input<typeof inStoreSaleSchema>;
