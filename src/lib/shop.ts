// Built-in shop details, used until an admin fills in the matching
// StoreSettings fields (see getStoreSettings in src/server/settings.ts).
// Real values taken from the store's verified Google Business listing.

/** wa.me format: country code, no "+", no spaces. */
export const DEFAULT_SHOP_WHATSAPP = "972595737545";

// Street/place names stay in Arabic on both /en and /ar, same as the
// terms/privacy pages' contact details.
export const DEFAULT_SHOP_ADDRESS = "جنين - الشارع العسكري - دوار البطيخة";

// Trimmed of the session-specific ?entry=/g_ep= tracking params Google
// appends when you copy a link from the app.
export const DEFAULT_SHOP_MAPS_URL =
  "https://www.google.com/maps/place/Leo+fashion/@32.4688758,35.2941389,19z/data=!4m14!1m7!3m6!1s0x151cff12fbb26517:0x3c86d81e7f04467e!2sLeo+fashion!8m2!3d32.469002!4d35.2947211!16s%2Fg%2F11hzlmchny!3m5!1s0x151cff12fbb26517:0x3c86d81e7f04467e!8m2!3d32.469002!4d35.2947211!16s%2Fg%2F11hzlmchny";

// What customers are told about pickup (agreed with the store owner).
export const PICKUP_READY_HOURS = 2;
export const PICKUP_HOLD_HOURS = 48;

export type ShopInfo = {
  address: string;
  /** Free text such as "Sat–Thu 10:00–21:00"; null hides the line. */
  hours: string | null;
  /** wa.me format. */
  whatsApp: string;
  mapsUrl: string;
};

/** Digits only, so "+972 59-573 7545" and "0595737545" both become usable wa.me numbers. */
export function normalizeWhatsApp(input: string): string {
  const digits = input.replace(/[^\d]/g, "");
  // A local Palestinian/Israeli mobile number (05XXXXXXXX) → 9725XXXXXXXX.
  if (/^05\d{8}$/.test(digits)) return `972${digits.slice(1)}`;
  return digits;
}

export function whatsAppLink(number: string, text?: string): string {
  const base = `https://wa.me/${number}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
