import { z } from "zod";

// Up to ₪1,000,000 in agorot.
const cashCents = z.number().int().min(0).max(100_000_000);

export const startShiftSchema = z.object({
  openingCashCents: cashCents,
});

export const endShiftSchema = z.object({
  shiftId: z.string().cuid(),
  countedCashCents: cashCents,
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export type StartShiftInput = z.input<typeof startShiftSchema>;
export type EndShiftInput = z.input<typeof endShiftSchema>;

export const recordWithdrawalSchema = z.object({
  amountCents: z.number().int().min(1).max(100_000_000),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((value) => (value ? value : undefined)),
  // An ended shift to put it in (owner only, to correct a past shift).
  // Without it, it goes into the shift that is open now.
  shiftId: z.string().cuid().optional(),
});

export const deleteWithdrawalSchema = z.object({ withdrawalId: z.string().cuid() });

export type RecordWithdrawalInput = z.input<typeof recordWithdrawalSchema>;
