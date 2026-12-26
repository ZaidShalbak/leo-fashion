// Maps a free-text ProductVariant.color string (e.g. "Black", "Heather
// Grey") to a CSS color for ProductCard's quick-add swatch dot. Curated
// aliases first for apparel terms that aren't valid CSS color keywords,
// then a static set of standard CSS named colors (covers "Navy", "Red",
// "Olive", etc. for free), then a hex/rgb/hsl literal check, then null —
// the caller falls back to an outlined circle with the color name as its
// label, never a broken or invisible swatch.
//
// Deliberately a static list rather than probing the DOM (e.g. setting
// `div.style.color` and reading it back) — this runs during SSR too (a
// "use client" component still renders server-side for the initial HTML),
// and `document` doesn't exist there. A DOM probe would silently resolve
// to "invalid" on the server and "valid" once hydrated on the client for
// every color not in ALIASES, producing a real hydration mismatch (server
// renders the outlined fallback, client repaints it as a colored dot).
const ALIASES: Record<string, string> = {
  "heather grey": "#9CA3AF",
  "heather gray": "#9CA3AF",
  charcoal: "#36454F",
  cream: "#FFFDD0",
  ivory: "#FFFFF0",
  khaki: "#C3B091",
  denim: "#1560BD",
  stone: "#928E85",
  sand: "#C2B280",
  rust: "#B7410E",
  burgundy: "#800020",
  camel: "#C19A6B",
  taupe: "#8B8589",
  multicolor: "#8B5CF6",
  multi: "#8B5CF6",
  anthracite: "#383E42",
  melange: "#A8A8A8",
  "grey melange": "#A8A8A8",
  "light grey melange": "#C9C9C9",
  "dark navy": "#1F2A44",
  // Jack & Jones' own colour names (they're on the tags and came over from
  // the old POS), approximated from the brand's swatches.
  "navy blazer": "#282D3C",
  moonbeam: "#CDC6BD",
  "cloud dancer": "#F0EEE9",
  "olive night": "#535040",
  "forest night": "#434237",
  "cashmere blue": "#A5B8D0",
  "chambray blue": "#9EB4D3",
  "kentucky blue": "#A5B3CC",
  "purple ash": "#8F8395",
  "hawthorn rose": "#884C5E",
  "mellow yellow": "#F0DD9D",
  "loden green": "#6E7153",
  "oil green": "#80856D",
  seagrass: "#959889",
  straw: "#E0C992",
  narcissus: "#E8C547",
  rubber: "#5E5A53",
  crockery: "#A49887",
  "rainy day": "#CFC8BD",
  cabernet: "#64242E",
  honey: "#BA9238",
  // Arabic colour names, as staff may type them.
  "أسود": "black",
  "اسود": "black",
  "أبيض": "white",
  "ابيض": "white",
  "كحلي": "#1F2A44",
  "أزرق": "#1D4ED8",
  "ازرق": "#1D4ED8",
  "سماوي": "#87CEEB",
  "رمادي": "#9CA3AF",
  "سكني": "#9CA3AF",
  "فضي": "silver",
  "بيج": "#D9C7A7",
  "بني": "#6B4423",
  "جملي": "#C19A6B",
  "عسلي": "#BA9238",
  "كريمي": "#FFFDD0",
  "أحمر": "#C62828",
  "احمر": "#C62828",
  "خمري": "#800020",
  "نبيتي": "#800020",
  "وردي": "#F4A6B8",
  "زهري": "#F4A6B8",
  "أخضر": "#2E7D32",
  "اخضر": "#2E7D32",
  "زيتي": "#6B6B3A",
  "أصفر": "#F2C94C",
  "اصفر": "#F2C94C",
  "برتقالي": "#F28C28",
  "بنفسجي": "#7E57C2",
  "موف": "#B784A7",
  "ذهبي": "gold",
  "تركواز": "turquoise",
  "فيروزي": "turquoise",
  "جينز": "#1560BD",
};

// American Eagle names colours with a 3-digit code whose first digit is the
// colour family (001 black, 100 white, 410 navy, 600s red/pink...). The old
// POS only had the code, so the swatch shows the family's typical shade.
const AE_CODE_FAMILIES: Record<string, string> = {
  "0": "#2B2B2B",
  "1": "#F3F0E8",
  "2": "#B59A72",
  "3": "#5B6B45",
  "4": "#2F4A73",
  "5": "#6E4E8A",
  "6": "#B4485A",
  "7": "#E3C25A",
  "8": "#D9793A",
};

// The CSS Color Module Level 3/4 named colors that a real apparel color
// name is realistically ever going to collide with — not the full ~148-
// keyword list, just the ones plausible as a literal ProductVariant.color
// value.
const CSS_NAMED_COLORS = new Set([
  "black", "white", "red", "green", "blue", "yellow", "orange", "purple",
  "pink", "brown", "grey", "gray", "navy", "teal", "olive", "maroon",
  "beige", "gold", "silver", "coral", "salmon", "khaki", "lavender",
  "turquoise", "indigo", "violet", "crimson", "plum", "orchid", "tan",
  "chocolate", "sienna", "peru", "wheat", "ivory", "azure", "mint",
  "lime", "magenta", "cyan", "aqua", "fuchsia", "chartreuse",
]);

const HEX_OR_FUNCTIONAL_COLOR = /^#[0-9a-f]{3,8}$|^(rgb|hsl)a?\(.+\)$/i;

function known(name: string): string | null {
  if (ALIASES[name]) return ALIASES[name];
  if (CSS_NAMED_COLORS.has(name)) return name;
  return null;
}

export function colorSwatchValue(colorName: string): string | null {
  const trimmed = colorName.trim();
  const normalized = trimmed.toLowerCase().replace(/\s+/g, " ");
  const exact = known(normalized);
  if (exact) return exact;
  if (HEX_OR_FUNCTIONAL_COLOR.test(trimmed)) return trimmed;

  const ae = /^(\d)\d\d$/.exec(normalized);
  if (ae) return AE_CODE_FAMILIES[ae[1]] ?? null;

  // A longer name that contains a known one ("Jjbowie Navy Blazer",
  // "Bowie Deep Lichen Green", "Dark Grey"): try runs of words, longest
  // and last first, since the colour usually ends the name.
  const words = normalized.split(" ");
  for (let len = Math.min(3, words.length - 1); len >= 1; len--) {
    for (let start = words.length - len; start >= 0; start--) {
      const hit = known(words.slice(start, start + len).join(" "));
      if (hit) return hit;
    }
  }
  return null;
}

