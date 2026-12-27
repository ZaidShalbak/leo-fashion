// Sizes for splitting the old POS's "One size" stock into real sizes
// (phone scanner → Split sizes).

/** The size every item imported from Hesabate came in with. */
export const ONE_SIZE = "One size";

export const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"] as const;
/** Jeans waist sizes. */
export const WAIST_SIZES = ["28", "29", "30", "31", "32", "33", "34", "36", "38", "40"] as const;

const LETTER_ALIASES: Record<string, string> = {
  "2XL": "XXL",
  XXXL: "3XL",
  "XXX-L": "3XL",
  "XX-L": "XXL",
  "X-L": "XL",
  "X-S": "XS",
};

/**
 * A size as typed or tapped → how it's stored: trimmed, Arabic digits made
 * western, letter sizes upper-cased ("xl" → "XL", "2xl" → "XXL"). Jeans
 * like "32/32" stay as they are. Empty → null.
 */
export function normalizeSize(raw: string): string | null {
  const value = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, " ")
    .trim();
  if (!value || value.length > 20) return null;
  if (/^[0-9]*[xsml]+(-?[xsml]+)*$/i.test(value)) {
    const upper = value.toUpperCase();
    return LETTER_ALIASES[upper] ?? upper;
  }
  return value;
}

function sizeRank(size: string): [number, number, string] {
  const letter = (LETTER_SIZES as readonly string[]).indexOf(size);
  if (letter >= 0) return [0, letter, size];
  const number = Number.parseFloat(size);
  if (Number.isFinite(number)) return [1, number, size];
  if (size === ONE_SIZE) return [3, 0, size];
  return [2, 0, size];
}

/** XS…3XL first, then numbers in order, then anything else, then "One size". */
export function compareSizes(a: string, b: string): number {
  const [ga, na, sa] = sizeRank(a);
  const [gb, nb, sb] = sizeRank(b);
  return ga - gb || na - nb || sa.localeCompare(sb);
}
