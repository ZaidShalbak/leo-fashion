// Automatic, readable SKUs, e.g. "LEE-4821-32-NAVY":
//   brand code - product number - size - colour
// Staff never have to invent one; an admin can still type their own in the
// product form's advanced section. Uniqueness against the database is
// handled by src/server/sku.ts, which appends -2, -3, ... on a collision.

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

function toAsciiDigits(value: string): string {
  return value.replace(ARABIC_DIGITS, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/** Upper-case ASCII letters and digits only. */
function asciiToken(value: string): string {
  return toAsciiDigits(value)
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Small stable hash, so the same text always gives the same code. */
function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function shortHash(value: string): string {
  return hashCode(value).toString(36).toUpperCase().slice(-3).padStart(3, "0");
}

// Colour and size names the shop is likely to type in Arabic. Anything not
// listed falls back to a short code derived from the text itself.
const ARABIC_COLOURS: Record<string, string> = {
  أسود: "BLACK",
  اسود: "BLACK",
  أبيض: "WHITE",
  ابيض: "WHITE",
  أزرق: "BLUE",
  ازرق: "BLUE",
  كحلي: "NAVY",
  أحمر: "RED",
  احمر: "RED",
  أخضر: "GREEN",
  اخضر: "GREEN",
  رمادي: "GREY",
  رصاصي: "GREY",
  بني: "BROWN",
  بيج: "BEIGE",
  زهري: "PINK",
  وردي: "PINK",
  أصفر: "YELLOW",
  اصفر: "YELLOW",
  برتقالي: "ORANGE",
  بنفسجي: "PURPLE",
  زيتي: "OLIVE",
  سماوي: "SKY",
  خمري: "WINE",
  عنابي: "WINE",
  كريمي: "CREAM",
  ذهبي: "GOLD",
  فضي: "SILVER",
};

const ARABIC_SIZES: Record<string, string> = {
  صغير: "S",
  وسط: "M",
  متوسط: "M",
  كبير: "L",
};

function arabicLookup(value: string, table: Record<string, string>): string | undefined {
  const words = value.trim().split(/\s+/);
  const mapped = words.map((w) => table[w]).filter(Boolean);
  return mapped.length > 0 ? mapped.join("") : undefined;
}

/** "Jack & Jones" → "JJ", "Lee" → "LEE", "Wrangler" → "WRAN", none → "LF". */
export function brandCode(brandName: string | null | undefined): string {
  if (!brandName) return "LF";
  const words = brandName
    .split(/[\s&+\-/.]+/)
    .map(asciiToken)
    .filter(Boolean);
  if (words.length === 0) return "LF";
  if (words.length === 1) return words[0].slice(0, 4);
  return words
    .map((w) => w[0])
    .join("")
    .slice(0, 4);
}

/** A 4-digit number that stays the same for a product forever. */
export function productNumber(productId: string): string {
  return String(hashCode(productId) % 10000).padStart(4, "0");
}

export function sizeCode(size: string): string {
  const ascii = asciiToken(size);
  if (ascii) return ascii.slice(0, 6);
  return arabicLookup(size, ARABIC_SIZES) ?? `S${shortHash(size.trim())}`;
}

export function colourCode(colour: string): string {
  const mapped = arabicLookup(colour, ARABIC_COLOURS);
  if (mapped) return mapped.slice(0, 8);
  const ascii = asciiToken(colour);
  if (ascii) return ascii.slice(0, 8);
  return `C${shortHash(colour.trim())}`;
}

export function buildSku(input: {
  brandName: string | null | undefined;
  productId: string;
  size: string;
  color: string;
}): string {
  return [
    brandCode(input.brandName),
    productNumber(input.productId),
    sizeCode(input.size),
    colourCode(input.color),
  ].join("-");
}

/**
 * The first of base, base-2, base-3, ... that isn't taken. `taken` holds
 * every SKU already in use (database + earlier ones in the same batch).
 */
export function firstFreeSku(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
