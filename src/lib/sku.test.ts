import { describe, expect, it } from "vitest";

import { brandCode, buildSku, colourCode, firstFreeSku, productNumber, sizeCode } from "./sku";

describe("brandCode", () => {
  it("uses initials for multi-word brands and the start of one-word brands", () => {
    expect(brandCode("Jack & Jones")).toBe("JJ");
    expect(brandCode("American Eagle")).toBe("AE");
    expect(brandCode("Lee")).toBe("LEE");
    expect(brandCode("Wrangler")).toBe("WRAN");
  });

  it("falls back to LF without a usable brand name", () => {
    expect(brandCode(null)).toBe("LF");
    expect(brandCode("ليو")).toBe("LF");
  });
});

describe("sizeCode / colourCode", () => {
  it("keeps Latin sizes and converts Arabic digits", () => {
    expect(sizeCode("32")).toBe("32");
    expect(sizeCode("٣٤")).toBe("34");
    expect(sizeCode("xl")).toBe("XL");
    expect(sizeCode("وسط")).toBe("M");
  });

  it("translates common Arabic colour names", () => {
    expect(colourCode("كحلي")).toBe("NAVY");
    expect(colourCode("أسود")).toBe("BLACK");
    expect(colourCode("Navy Blue")).toBe("NAVYBLUE");
  });

  it("gives unknown Arabic colours a short stable code", () => {
    const code = colourCode("فستقي");
    expect(code).toMatch(/^C[0-9A-Z]{3}$/);
    expect(colourCode("فستقي")).toBe(code);
    expect(colourCode("تركوازي")).not.toBe(code);
  });
});

describe("buildSku", () => {
  it("reads brand-number-size-colour, with a stable number per product", () => {
    const sku = buildSku({ brandName: "Lee", productId: "ckproduct1", size: "32", color: "Navy" });
    expect(sku).toMatch(/^LEE-\d{4}-32-NAVY$/);
    expect(productNumber("ckproduct1")).toBe(sku.split("-")[1]);
    expect(buildSku({ brandName: "Lee", productId: "ckproduct1", size: "32", color: "Navy" })).toBe(
      sku
    );
  });
});

describe("firstFreeSku", () => {
  it("adds -2, -3, ... on a collision", () => {
    expect(firstFreeSku("A", new Set())).toBe("A");
    expect(firstFreeSku("A", new Set(["A"]))).toBe("A-2");
    expect(firstFreeSku("A", new Set(["A", "A-2"]))).toBe("A-3");
  });
});
