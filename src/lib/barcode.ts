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
