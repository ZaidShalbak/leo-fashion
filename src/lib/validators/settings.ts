import { z } from "zod";

// Partial: each settings control saves only its own field.
export const storeSettingsUpdateSchema = z
  .object({
    salesPageVisible: z.boolean(),
    posMaxStaffDiscountPercent: z.number().int().min(0).max(100),
    posReturnWindowDays: z.number().int().min(0).max(365),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

export type StoreSettingsUpdateInput = z.infer<typeof storeSettingsUpdateSchema>;
