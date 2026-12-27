import { describe, expect, it } from "vitest";

import { businessDayRange } from "@/lib/businessDay";
import {
  financeReport,
  parseShekels,
  periodRange,
  shiftPeriod,
  supplierBalanceCents,
  type FinanceOrder,
} from "@/lib/finance";

const noon = (date: string) => new Date(businessDayRange(date).start.getTime() + 12 * 3600_000);

function order(date: string, revenue: number, cost: number | null, extra: Partial<FinanceOrder> = {}): FinanceOrder {
  return {
    createdAt: noon(date),
    status: "delivered",
    channel: "in_store",
    subtotalCents: revenue,
    discountCents: 0,
    items: [{ quantity: 1, costCentsSnapshot: cost }],
    ...extra,
  };
}

describe("periodRange / shiftPeriod", () => {
  it("covers a day, a month and a year", () => {
    expect(periodRange("day", "2027-02-10")).toEqual({ from: "2027-02-10", to: "2027-02-10" });
    expect(periodRange("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodRange("year", "2027-06-01")).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });

  it("steps to the neighbouring period", () => {
    expect(shiftPeriod("day", "2027-03-01", -1)).toBe("2027-02-28");
    expect(shiftPeriod("month", "2027-01-31", -1)).toBe("2026-12-01");
    expect(shiftPeriod("year", "2027-05-05", 1)).toBe("2028-01-01");
  });
});

describe("financeReport", () => {
  it("adds up sales, cost, refunds, expenses and suppliers for a month", () => {
    const report = financeReport("month", "2027-03-15", {
      orders: [
        order("2027-03-01", 10000, 4000),
        order("2027-03-02", 5000, null, { channel: "online", discountCents: 500 }),
        order("2027-03-02", 9999, 1, { status: "cancelled" }),
        order("2027-04-01", 7000, 3000), // next month
      ],
      returns: [
        {
          createdAt: noon("2027-03-03"),
          refundCents: 10000,
          items: [{ quantity: 1, restocked: true, orderItem: { costCentsSnapshot: 4000 } }],
        },
      ],
      expenses: [
        { expenseDate: "2027-03-01", category: "rent", amountCents: 2000 },
        { expenseDate: "2027-03-31", category: "transport", amountCents: 300 },
        { expenseDate: "2027-02-28", category: "rent", amountCents: 9999 },
      ],
      purchases: [{ purchaseDate: "2027-03-05", totalCents: 8000, paidCents: 3000 }],
      payments: [
        { paidDate: "2027-03-20", amountCents: 1000 },
        { paidDate: "2027-04-02", amountCents: 9999 },
      ],
    });

    expect(report.inStoreSalesCents).toBe(10000);
    expect(report.onlineSalesCents).toBe(4500);
    expect(report.refundsCents).toBe(10000);
    expect(report.revenueCents).toBe(4500);
    expect(report.costCents).toBe(0); // 4000 sold, 4000 back in stock
    expect(report.unknownCostUnits).toBe(1);
    expect(report.grossProfitCents).toBe(4500);
    expect(report.expensesCents).toBe(2300);
    expect(report.expensesByCategory).toEqual([
      { category: "rent", amountCents: 2000 },
      { category: "transport", amountCents: 300 },
    ]);
    expect(report.netProfitCents).toBe(2200);
    expect(report.purchasesCents).toBe(8000);
    expect(report.paidToSuppliersCents).toBe(4000);

    expect(report.rows).toHaveLength(31);
    const first = report.rows[0]!;
    expect(first).toEqual({
      key: "2027-03-01",
      revenueCents: 10000,
      costCents: 4000,
      expensesCents: 2000,
      netProfitCents: 4000,
    });
    expect(report.rows[2]!.revenueCents).toBe(-10000);
    expect(report.rows.reduce((s, r) => s + r.netProfitCents, 0)).toBe(report.netProfitCents);
  });

  it("breaks a year into months and a day into nothing", () => {
    const year = financeReport("year", "2027-01-01", {
      orders: [order("2027-03-01", 1000, 100)],
      returns: [],
      expenses: [],
      purchases: [],
      payments: [],
    });
    expect(year.rows.map((r) => r.key)).toHaveLength(12);
    expect(year.rows[2]).toMatchObject({ key: "2027-03", revenueCents: 1000, netProfitCents: 900 });

    const day = financeReport("day", "2027-03-01", {
      orders: [order("2027-03-01", 1000, 100)],
      returns: [],
      expenses: [],
      purchases: [],
      payments: [],
    });
    expect(day.rows).toEqual([]);
    expect(day.netProfitCents).toBe(900);
  });
});

describe("supplierBalanceCents", () => {
  it("is bought minus paid", () => {
    expect(
      supplierBalanceCents(
        [
          { totalCents: 10000, paidCents: 2000 },
          { totalCents: 5000, paidCents: 5000 },
        ],
        [{ amountCents: 3000 }]
      )
    ).toBe(5000);
  });
});

describe("parseShekels", () => {
  it("reads western and Arabic digits", () => {
    expect(parseShekels("12.5")).toBe(1250);
    expect(parseShekels("١٢٣٫٥")).toBe(12350);
    expect(parseShekels("abc")).toBeNull();
    expect(parseShekels("-3")).toBeNull();
  });
});
