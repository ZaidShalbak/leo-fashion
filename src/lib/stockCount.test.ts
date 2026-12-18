import { describe, expect, it } from "vitest";

import { stockAfterCount } from "./stockCount";

describe("stockAfterCount", () => {
  it("sets stock to the count when nothing changed meanwhile", () => {
    expect(stockAfterCount(7, 10, 10)).toBe(7);
  });

  it("keeps sales and returns made during the count", () => {
    expect(stockAfterCount(7, 10, 8)).toBe(5); // 2 sold after scanning
    expect(stockAfterCount(7, 10, 11)).toBe(8); // 1 returned
  });

  it("never goes below zero", () => {
    expect(stockAfterCount(0, 3, 1)).toBe(0);
  });
});
