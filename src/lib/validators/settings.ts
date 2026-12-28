import { z } from "zod";

import { normalizeWhatsApp } from "@/lib/shop";

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v ? v : null));
}

// Partial: each settings control saves only its own field.
export const storeSettingsUpdateSchema = z
  .object({
    salesPageVisible: z.boolean(),
    posMaxStaffDiscountPercent: z.number().int().min(0).max(100),
    posReturnWindowDays: z.number().int().min(0).max(365),
    pickupEnabled: z.boolean(),
    // Blank clears the field back to the built-in default (null).
    shopAddress: optionalText(200),
    shopHours: optionalText(200),
    receiptNote: optionalText(200),
    shopWhatsApp: z
      .string()
      .trim()
      .max(30)
      .transform((v) => (v ? normalizeWhatsApp(v) : null))
      .refine((v) => v === null || /^\d{8,15}$/.test(v), {
        message: "Enter the WhatsApp number with country code, e.g. 972595737545.",
      }),
    shopMapsUrl: z
      .string()
      .trim()
      .max(1000)
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^https:\/\//.test(v), {
        message: "The map link must start with https://",
      }),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update." });

export type StoreSettingsUpdateInput = z.infer<typeof storeSettingsUpdateSchema>;
