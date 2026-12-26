import { describe, expect, it } from "vitest";

import { matchesFacetFilters, parseProductFilterParams } from "./productFilters";

const product = {
  brand: null,
  collections: [],
  variants: [
    { size: "M", color: "Black", inventoryQuantity: 0 },
    { size: "L", color: "Navy", inventoryQuantity: 3 },
  ],
};
const base = { brands: [], categories: [], colors: [], sizes: [] };

describe("in-stock filter", () => {
  it("reads ?inStock=1 only", () => {
    expect(parseProductFilterParams({ inStock: "1" }).inStock).toBe(true);
    expect(parseProductFilterParams({ inStock: "yes" }).inStock).toBe(false);
    expect(parseProductFilterParams({}).inStock).toBe(false);
  });

  it("keeps products with any stock", () => {
    expect(matchesFacetFilters(product, { ...base, inStock: true })).toBe(true);
    const soldOut = { ...product, variants: [{ size: "M", color: "Black", inventoryQuantity: 0 }] };
    expect(matchesFacetFilters(soldOut, { ...base, inStock: true })).toBe(false);
    expect(matchesFacetFilters(soldOut, base)).toBe(true);
  });

  it("with a size picked, needs that size in stock", () => {
    expect(matchesFacetFilters(product, { ...base, sizes: ["M"] })).toBe(true);
    expect(matchesFacetFilters(product, { ...base, sizes: ["M"], inStock: true })).toBe(false);
    expect(matchesFacetFilters(product, { ...base, sizes: ["L"], inStock: true })).toBe(true);
  });
});
