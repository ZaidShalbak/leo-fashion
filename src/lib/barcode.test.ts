import { describe, expect, it } from "vitest";

import { hasArabicLetters, isValidBarcode, normalizeBarcode } from "./barcode";
import { assignBarcodeSchema } from "./validators/barcode";

describe("normalizeBarcode", () => {
  it("leaves a plain EAN-13 unchanged", () => {
    expect(normalizeBarcode("5714817234561")).toBe("5714817234561");
  });

  it("maps Arabic-Indic digits (scanner on an Arabic keyboard layout) to ASCII", () => {
    expect(normalizeBarcode("٥٧١٤٨١٧٢٣٤٥٦١")).toBe("5714817234561");
  });

  it("maps extended (Persian) Arabic-Indic digits too", () => {
    expect(normalizeBarcode("۵۷۱۴۸۱۷۲۳۴۵۶۱")).toBe("5714817234561");
  });

  it("strips whitespace and bidi marks, and upper-cases letters", () => {
    expect(normalizeBarcode(" lf-0012\u200e \n")).toBe("LF-0012");
  });
});

describe("isValidBarcode / hasArabicLetters", () => {
  it("accepts digits, letters, '-' and '.' within 4–48 characters", () => {
    expect(isValidBarcode("012345678905")).toBe(true);
    expect(isValidBarcode("LF-0012.A")).toBe(true);
  });

  it("rejects too-short codes and other characters", () => {
    expect(isValidBarcode("123")).toBe(false);
    expect(isValidBarcode("12 34")).toBe(false);
    expect(isValidBarcode("ABC/123")).toBe(false);
  });

  it("detects Arabic letters (letters scanned under an Arabic layout)", () => {
    expect(hasArabicLetters("لا-٠٠١٢")).toBe(true);
    expect(hasArabicLetters("٠٠١٢٣")).toBe(false);
  });
});

describe("assignBarcodeSchema", () => {
  const variantId = "ckvariant0000000000000000";

  it("normalizes before validating", () => {
    const parsed = assignBarcodeSchema.safeParse({ variantId, barcode: "٥٧١٤ ٨١٧٢" });
    expect(parsed.success && parsed.data.barcode).toBe("57148172");
  });

  it("rejects an invalid code", () => {
    expect(assignBarcodeSchema.safeParse({ variantId, barcode: "12" }).success).toBe(false);
  });
});
