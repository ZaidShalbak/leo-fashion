import { describe, expect, it } from "vitest";

import {
  profitSummary,
  revenueByDay,
  revenueByDeliveryZone,
  topProducts,
  type AnalyticsOrder,
  type AnalyticsReturn,
} from "./analytics";

const NOW = new Date("2026-12-18T12:00:00Z");

function order(overrides: Partial<AnalyticsOrder> = {}): AnalyticsOrder {
  return {
    id: "o1",
    status: "delivered",
    createdAt: new Date("2026-12-10T10:00:00Z"),
    // 2 × Jeans at 100.00 (cost 40.00), 10% discount.
    subtotalCents: 20000,
    discountCents: 2000,
    deliveryZoneNameSnapshot: "Hebron",
    channel: "online",
    discountCodeSnapshot: null,
    items: [{ titleSnapshot: "Jeans", priceCents: 10000, quantity: 2, costCentsSnapshot: 4000 }],
    ...overrides,
  };
}

function ret(overrides: Partial<AnalyticsReturn> = {}): AnalyticsReturn {
  // One of the two jeans back: paid 90.00 for it after the discount.
  return {
    createdAt: new Date("2026-12-15T10:00:00Z"),
    refundCents: 9000,
    order: { channel: "online", deliveryZoneNameSnapshot: "Hebron" },
    items: [
      {
        quantity: 1,
        refundCents: 9000,
        restocked: true,
        orderItem: { titleSnapshot: "Jeans", priceCents: 10000, costCentsSnapshot: 4000 },
      },
    ],
    ...overrides,
  };
}

describe("profitSummary", () => {
  it("is unchanged with no returns", () => {
    const s = profitSummary([order()], []);
    expect(s).toMatchObject({ revenueCents: 18000, refundCents: 0, costCents: 8000, profitCents: 10000 });
  });

  it("subtracts the refund and gets the cost back for a restocked unit", () => {
    const s = profitSummary([order()], [ret()]);
    expect(s).toMatchObject({ revenueCents: 9000, refundCents: 9000, costCents: 4000, profitCents: 5000 });
    expect(s.orderCount).toBe(1);
  });

  it("keeps the cost of a damaged unit as a loss", () => {
    const damaged = ret();
    damaged.items[0].restocked = false;
    const s = profitSummary([order()], [damaged]);
    expect(s).toMatchObject({ revenueCents: 9000, costCents: 8000, profitCents: 1000 });
  });

  it("nets to zero when everything is returned and restocked", () => {
    const all = ret({ refundCents: 18000 });
    all.items[0] = { ...all.items[0], quantity: 2, refundCents: 18000 };
    const s = profitSummary([order()], [all]);
    expect(s).toMatchObject({ revenueCents: 0, costCents: 0, profitCents: 0, marginPercent: null });
  });
});

describe("revenueByDay", () => {
  it("subtracts a refund on the day of the return, not the sale", () => {
    const days = revenueByDay([order()], [ret()], 30, NOW);
    const sale = days.find((d) => d.date === "2026-12-10");
    const refund = days.find((d) => d.date === "2026-12-15");
    expect(sale).toMatchObject({ revenue: 18000, profit: 10000 });
    expect(refund).toMatchObject({ revenue: -9000, profit: -5000 });
  });

  it("ignores returns before the window", () => {
    const old = ret({ createdAt: new Date("2026-01-01T10:00:00Z") });
    const days = revenueByDay([], [old], 30, NOW);
    expect(days.every((d) => d.revenue === 0)).toBe(true);
  });
});

describe("topProducts", () => {
  it("takes returned units off at list price", () => {
    const [jeans] = topProducts([order()], [ret()], 10);
    expect(jeans).toEqual({ title: "Jeans", quantity: 1, revenueCents: 10000 });
  });

  it("drops a product whose units were all returned", () => {
    const all = ret();
    all.items[0] = { ...all.items[0], quantity: 2 };
    expect(topProducts([order()], [all], 10)).toEqual([]);
  });
});

describe("revenueByDeliveryZone", () => {
  it("subtracts refunds from the original order's zone", () => {
    const counter = order({ id: "o2", channel: "in_store", deliveryZoneNameSnapshot: null });
    const counterReturn = ret({ order: { channel: "in_store", deliveryZoneNameSnapshot: null } });
    const rows = revenueByDeliveryZone([order(), counter], [counterReturn], "Unknown", "In-store");
    expect(rows).toEqual([
      { zoneName: "Hebron", revenueCents: 18000 },
      { zoneName: "In-store", revenueCents: 9000 },
    ]);
  });
});
