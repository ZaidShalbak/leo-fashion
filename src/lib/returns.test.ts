import { describe, expect, it } from "vitest";

import { isWithinReturnWindow, lineNetCents, parseReceiptCode, refundCentsFor } from "./returns";

describe("lineNetCents", () => {
  it("is the plain line amount without a discount", () => {
    const net = lineNetCents(
      [
        { id: "a", priceCents: 21900, quantity: 1 },
        { id: "b", priceCents: 6900, quantity: 2 },
      ],
      0
    );
    expect(net.get("a")).toBe(21900);
    expect(net.get("b")).toBe(13800);
  });

  it("splits the discount by line amount and always adds up to subtotal − discount", () => {
    const lines = [
      { id: "a", priceCents: 1000, quantity: 1 },
      { id: "b", priceCents: 1000, quantity: 1 },
      { id: "c", priceCents: 1000, quantity: 1 },
    ];
    const net = lineNetCents(lines, 100); // 33.33 each, one agora left over
    const values = ["a", "b", "c"].map((id) => net.get(id)!);
    expect(values.reduce((s, v) => s + v, 0)).toBe(2900);
    expect(values.sort()).toEqual([966, 967, 967]);
  });

  it("never takes off more than the line amounts", () => {
    const net = lineNetCents([{ id: "a", priceCents: 500, quantity: 1 }], 900);
    expect(net.get("a")).toBe(0);
  });
});

describe("refundCentsFor", () => {
  it("refunds a share of what the line cost", () => {
    expect(refundCentsFor(30000, 3, 0, 1)).toBe(10000);
    expect(refundCentsFor(30000, 3, 0, 3)).toBe(30000);
  });

  it("refunds the same total one unit at a time as all at once", () => {
    const net = 10001;
    const one = refundCentsFor(net, 3, 0, 1) + refundCentsFor(net, 3, 1, 1) + refundCentsFor(net, 3, 2, 1);
    expect(one).toBe(net);
    expect(refundCentsFor(net, 3, 0, 3)).toBe(net);
  });

  it("refunds nothing for nothing", () => {
    expect(refundCentsFor(5000, 2, 0, 0)).toBe(0);
  });
});

describe("isWithinReturnWindow", () => {
  const soldAt = new Date("2026-12-01T10:00:00Z");
  it("allows returns up to the end of the window", () => {
    expect(isWithinReturnWindow(soldAt, new Date("2026-12-15T10:00:00Z"), 14)).toBe(true);
    expect(isWithinReturnWindow(soldAt, new Date("2026-12-15T10:00:01Z"), 14)).toBe(false);
  });
});

describe("parseReceiptCode", () => {
  it("reads digits as a receipt number and 8 characters as an order number", () => {
    expect(parseReceiptCode("1001")).toEqual({ kind: "receipt", number: 1001 });
    expect(parseReceiptCode("AB12CD34")).toEqual({ kind: "order", suffix: "ab12cd34" });
    expect(parseReceiptCode("NOT-A-CODE")).toBeNull();
  });
});
