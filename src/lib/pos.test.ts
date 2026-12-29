import { describe, expect, it } from "vitest";

import {
  calculateChangeCents,
  calculatePosTotals,
  calculatePosTotalsForAmount,
  formatDiscountPercent,
  maxDiscountCents,
  quickCashAmountsCents,
} from "./pos";
import { inStoreSaleSchema } from "./validators/pos";

describe("amount discounts", () => {
  it("takes the amount off and works out its share", () => {
    expect(calculatePosTotalsForAmount(98000, 13000)).toEqual({
      subtotalCents: 98000,
      discountCents: 13000,
      totalCents: 85000,
      discountPercent: (13000 * 100) / 98000,
    });
  });

  it("never takes off more than the subtotal", () => {
    expect(calculatePosTotalsForAmount(5000, 9000)).toMatchObject({ discountCents: 5000, totalCents: 0 });
    expect(calculatePosTotalsForAmount(0, 100)).toMatchObject({ discountCents: 0, discountPercent: 0 });
  });

  it("allows exactly what the limit's percentage gives", () => {
    expect(maxDiscountCents(98000, 20)).toBe(19600);
    expect(maxDiscountCents(6210, 15)).toBe(932);
  });

  it("formats the share with at most one decimal", () => {
    expect(formatDiscountPercent((13000 * 100) / 98000)).toBe("13.3");
    expect(formatDiscountPercent(20)).toBe("20");
    expect(formatDiscountPercent(12.96)).toBe("13");
  });
});

describe("calculatePosTotals", () => {
  it("applies no discount at 0%", () => {
    expect(calculatePosTotals(35700, 0)).toEqual({ subtotalCents: 35700, discountCents: 0, totalCents: 35700 });
  });

  it("rounds the discount to the nearest agora", () => {
    expect(calculatePosTotals(999, 15)).toEqual({ subtotalCents: 999, discountCents: 150, totalCents: 849 });
  });

  it("clamps the percentage to 0–100", () => {
    expect(calculatePosTotals(1000, 150).totalCents).toBe(0);
    expect(calculatePosTotals(1000, -5).totalCents).toBe(1000);
  });
});

describe("calculateChangeCents", () => {
  it("returns the change, or null when the cash doesn't cover the total", () => {
    expect(calculateChangeCents(35700, 40000)).toBe(4300);
    expect(calculateChangeCents(35700, 35700)).toBe(0);
    expect(calculateChangeCents(35700, 20000)).toBeNull();
  });
});

describe("quickCashAmountsCents", () => {
  it("offers the exact amount, then round notes above it", () => {
    expect(quickCashAmountsCents(35700)).toEqual([35700, 40000]);
    expect(quickCashAmountsCents(6900)).toEqual([6900, 10000, 20000]);
  });

  it("doesn't repeat a total that is already round", () => {
    expect(quickCashAmountsCents(10000)).toEqual([10000, 15000, 20000]);
  });
});

describe("inStoreSaleSchema", () => {
  const line = { variantId: "ckvariant0000000000000000", quantity: 1 };

  it("requires at least one line and a payment method", () => {
    expect(inStoreSaleSchema.safeParse({ lines: [], paymentMethod: "cash" }).success).toBe(false);
    expect(inStoreSaleSchema.safeParse({ lines: [line] }).success).toBe(false);
  });

  it("defaults the discount to 0 and drops blank customer details", () => {
    const parsed = inStoreSaleSchema.parse({ lines: [line], paymentMethod: "card", customerName: "  " });
    expect(parsed.discountPercent).toBe(0);
    expect(parsed.customerName).toBeUndefined();
  });

  it("rejects a discount over 100%", () => {
    expect(inStoreSaleSchema.safeParse({ lines: [line], paymentMethod: "card", discountPercent: 101 }).success).toBe(false);
  });
});
