import { describe, expect, it } from "vitest";

import { compareSizes, normalizeSize, ONE_SIZE } from "@/lib/sizes";

describe("normalizeSize", () => {
  it("upper-cases letter sizes and reads Arabic digits", () => {
    expect(normalizeSize(" m ")).toBe("M");
    expect(normalizeSize("xl")).toBe("XL");
    expect(normalizeSize("2xl")).toBe("XXL");
    expect(normalizeSize("٣٢")).toBe("32");
    expect(normalizeSize("32/32")).toBe("32/32");
    expect(normalizeSize("   ")).toBeNull();
  });
});

describe("compareSizes", () => {
  it("orders letters, then numbers, then the rest, then One size", () => {
    expect([ONE_SIZE, "32", "L", "Free", "S", "30", "XXL"].sort(compareSizes)).toEqual([
      "S",
      "L",
      "XXL",
      "30",
      "32",
      "Free",
      ONE_SIZE,
    ]);
  });
});
