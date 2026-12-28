// Barcode normalization, shared by the admin barcode-linking screen and
// (later) the in-store sale screen, so a code is stored and looked up in
// exactly one canonical form.
//
// A USB/Bluetooth scanner "types" the code through the computer's active
// keyboard layout. Under an Arabic layout the digit row can produce
// Arabic-Indic digits (٠-٩, or the Persian ۰-۹ forms), which are mapped
// back to ASCII here. Letters can't be recovered the same way (an Arabic
// layout turns them into unrelated Arabic letters), so a code containing
// Arabic letters is flagged separately to tell staff to switch the
// keyboard to English rather than silently storing garbage.

const ARABIC_INDIC_ZERO = 0x0660; // ٠
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0; // ۰

/** Letters, digits, '-' and '.', 4–48 characters, after normalization. */
export const BARCODE_PATTERN = /^[0-9A-Z.-]{4,48}$/;

export function normalizeBarcode(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - ARABIC_INDIC_ZERO))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - EXTENDED_ARABIC_INDIC_ZERO))
    .replace(/[\s\u200e\u200f\u2066-\u2069]/g, "")
    .toUpperCase();
}

/** True when the input has Arabic letters, i.e. it was scanned/typed under an Arabic keyboard layout. */
export function hasArabicLetters(raw: string): boolean {
  return /[\u0621-\u064a]/.test(raw);
}

export function isValidBarcode(normalized: string): boolean {
  return BARCODE_PATTERN.test(normalized);
}

const isGtin = (code: string) => /^(\d{8}|\d{12,14})$/.test(code) && !/^0{4}/.test(code);

/** Google Images results for a barcode: the item on other shops' sites, for finding photos. */
export function barcodeImageSearchUrl(barcode: string): string {
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(normalizeBarcode(barcode))}`;
}

/**
 * A product's barcodes grouped by colour (photos are tagged by colour),
 * real product numbers first (main barcodes before extras), each code once. Colours with no barcode are left out.
 */
export function barcodesByColor(
  variants: { color: string; barcode: string | null; extraBarcodes?: { barcode: string }[] }[]
): { color: string; codes: string[] }[] {
  const groups = new Map<string, { main: string[]; extra: string[] }>();
  for (const v of variants) {
    const group = groups.get(v.color) ?? { main: [], extra: [] };
    if (v.barcode) group.main.push(v.barcode);
    for (const e of v.extraBarcodes ?? []) group.extra.push(e.barcode);
    groups.set(v.color, group);
  }
  return [...groups]
    .map(([color, g]) => {
      const codes = [...new Set([...g.main, ...g.extra])];
      // Real product numbers (EAN/UPC) first: the old POS's own codes such
      // as "000002557" aren't on the web.
      return { color, codes: [...codes.filter(isGtin), ...codes.filter((c) => !isGtin(c))] };
    })
    .filter((g) => g.codes.length > 0);
}
