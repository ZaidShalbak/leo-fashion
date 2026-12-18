import { z } from "zod";

import { isBusinessDate } from "@/lib/businessDay";

const businessDate = z.string().refine(isBusinessDate, { message: "Invalid date." });
// Up to ₪1,000,000 in agorot.
const cashCents = z.number().int().min(0).max(100_000_000);

export const openTillSchema = z.object({
  date: businessDate,
  openingCashCents: cashCents,
});

export const closeTillSchema = z.object({
  date: businessDate,
  countedCashCents: cashCents,
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export type OpenTillInput = z.input<typeof openTillSchema>;
export type CloseTillInput = z.input<typeof closeTillSchema>;
