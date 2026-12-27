// Pure money math for the owner's reports and supplier balances, kept apart
// from the database reads in src/server/finance.ts so it can be unit-tested.
//
// Revenue and cost follow src/lib/analytics.ts: merchandise only (no
// delivery fees), cancelled orders excluded, refunds subtracted on the day
// of the return, and the cost of restocked returned units given back.
// Every date is a shop day (src/lib/businessDay.ts).

import type { ExpenseCategory, OrderChannel, OrderStatus } from "@prisma/client";

import { businessDateOf, isBusinessDate } from "@/lib/businessDay";

export type ReportPeriod = "day" | "month" | "year";

export const REPORT_PERIODS: readonly ReportPeriod[] = ["day", "month", "year"];

/** First and last shop day (inclusive) of the period containing `date`. */
export function periodRange(period: ReportPeriod, date: string): { from: string; to: string } {
  if (!isBusinessDate(date)) throw new Error(`Invalid date: ${date}`);
  const [y, m] = date.split("-").map(Number);
  if (period === "day") return { from: date, to: date };
  if (period === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}` };
}

/** The same period one step earlier (−1) or later (+1), as its first day. */
export function shiftPeriod(period: ReportPeriod, date: string, step: -1 | 1): string {
  const [y, m, d] = date.split("-").map(Number);
  const next =
    period === "day"
      ? new Date(Date.UTC(y, m - 1, d + step))
      : period === "month"
        ? new Date(Date.UTC(y, m - 1 + step, 1))
        : new Date(Date.UTC(y + step, 0, 1));
  return next.toISOString().slice(0, 10);
}

/** The rows of a report's breakdown: days of a month, months of a year. */
export function bucketKey(period: ReportPeriod, date: string): string {
  return period === "year" ? date.slice(0, 7) : date;
}

function bucketKeys(period: ReportPeriod, from: string, to: string): string[] {
  if (period === "day") return [];
  if (period === "year") {
    const year = from.slice(0, 4);
    return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  }
  const keys: string[] = [];
  for (let day = from; day <= to; day = shiftPeriod("day", day, 1)) keys.push(day);
  return keys;
}

export type FinanceOrder = {
  createdAt: Date;
  status: OrderStatus;
  channel: OrderChannel;
  subtotalCents: number;
  discountCents: number;
  items: { quantity: number; costCentsSnapshot: number | null }[];
};

export type FinanceReturn = {
  createdAt: Date;
  refundCents: number;
  items: { quantity: number; restocked: boolean; orderItem: { costCentsSnapshot: number | null } }[];
};

export type FinanceExpense = { expenseDate: string; category: ExpenseCategory; amountCents: number };
export type FinancePurchase = { purchaseDate: string; totalCents: number; paidCents: number };
export type FinancePayment = { paidDate: string; amountCents: number };

export type FinanceRow = {
  key: string;
  revenueCents: number;
  costCents: number;
  expensesCents: number;
  netProfitCents: number;
};

export type FinanceReport = {
  period: ReportPeriod;
  from: string;
  to: string;
  inStoreSalesCents: number;
  onlineSalesCents: number;
  refundsCents: number;
  /** Sales minus refunds. */
  revenueCents: number;
  /** Cost of the units sold, minus the cost of units returned to stock. */
  costCents: number;
  /** Units sold in the period with no recorded cost (counted as 0). */
  unknownCostUnits: number;
  grossProfitCents: number;
  expensesByCategory: { category: ExpenseCategory; amountCents: number }[];
  expensesCents: number;
  netProfitCents: number;
  purchasesCents: number;
  /** Paid to suppliers in the period: at purchase time plus later payments. */
  paidToSuppliersCents: number;
  rows: FinanceRow[];
};

/**
 * Profit and loss for one period. Callers pass only records inside the
 * period ([from, to]); anything outside is ignored all the same.
 */
export function financeReport(
  period: ReportPeriod,
  date: string,
  data: {
    orders: FinanceOrder[];
    returns: FinanceReturn[];
    expenses: FinanceExpense[];
    purchases: FinancePurchase[];
    payments: FinancePayment[];
  }
): FinanceReport {
  const { from, to } = periodRange(period, date);
  const inPeriod = (day: string) => day >= from && day <= to;

  const rows = new Map<string, FinanceRow>();
  for (const key of bucketKeys(period, from, to)) {
    rows.set(key, { key, revenueCents: 0, costCents: 0, expensesCents: 0, netProfitCents: 0 });
  }
  const row = (day: string) => rows.get(bucketKey(period, day));

  let inStoreSalesCents = 0;
  let onlineSalesCents = 0;
  let refundsCents = 0;
  let costCents = 0;
  let unknownCostUnits = 0;

  for (const order of data.orders) {
    if (order.status === "cancelled") continue;
    const day = businessDateOf(order.createdAt);
    if (!inPeriod(day)) continue;
    const revenue = order.subtotalCents - order.discountCents;
    if (order.channel === "in_store") inStoreSalesCents += revenue;
    else onlineSalesCents += revenue;
    let cost = 0;
    for (const item of order.items) {
      if (item.costCentsSnapshot == null) unknownCostUnits += item.quantity;
      else cost += item.costCentsSnapshot * item.quantity;
    }
    costCents += cost;
    const r = row(day);
    if (r) {
      r.revenueCents += revenue;
      r.costCents += cost;
    }
  }

  for (const ret of data.returns) {
    const day = businessDateOf(ret.createdAt);
    if (!inPeriod(day)) continue;
    let recovered = 0;
    for (const item of ret.items) {
      if (item.restocked && item.orderItem.costCentsSnapshot != null) {
        recovered += item.orderItem.costCentsSnapshot * item.quantity;
      }
    }
    refundsCents += ret.refundCents;
    costCents -= recovered;
    const r = row(day);
    if (r) {
      r.revenueCents -= ret.refundCents;
      r.costCents -= recovered;
    }
  }

  const byCategory = new Map<ExpenseCategory, number>();
  let expensesCents = 0;
  for (const expense of data.expenses) {
    if (!inPeriod(expense.expenseDate)) continue;
    expensesCents += expense.amountCents;
    byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.amountCents);
    const r = row(expense.expenseDate);
    if (r) r.expensesCents += expense.amountCents;
  }

  let purchasesCents = 0;
  let paidToSuppliersCents = 0;
  for (const purchase of data.purchases) {
    if (!inPeriod(purchase.purchaseDate)) continue;
    purchasesCents += purchase.totalCents;
    paidToSuppliersCents += purchase.paidCents;
  }
  for (const payment of data.payments) {
    if (inPeriod(payment.paidDate)) paidToSuppliersCents += payment.amountCents;
  }

  for (const r of rows.values()) r.netProfitCents = r.revenueCents - r.costCents - r.expensesCents;

  const revenueCents = inStoreSalesCents + onlineSalesCents - refundsCents;
  const grossProfitCents = revenueCents - costCents;
  return {
    period,
    from,
    to,
    inStoreSalesCents,
    onlineSalesCents,
    refundsCents,
    revenueCents,
    costCents,
    unknownCostUnits,
    grossProfitCents,
    expensesByCategory: [...byCategory.entries()]
      .map(([category, amountCents]) => ({ category, amountCents }))
      .sort((a, b) => b.amountCents - a.amountCents),
    expensesCents,
    netProfitCents: grossProfitCents - expensesCents,
    purchasesCents,
    paidToSuppliersCents,
    rows: [...rows.values()],
  };
}

/** What the shop still owes a supplier: bought − paid when buying − paid later. */
export function supplierBalanceCents(
  purchases: { totalCents: number; paidCents: number }[],
  payments: { amountCents: number }[]
): number {
  const owed = purchases.reduce((sum, p) => sum + p.totalCents - p.paidCents, 0);
  return owed - payments.reduce((sum, p) => sum + p.amountCents, 0);
}

/** "123.5" or "١٢٣٫٥" → 12350 agorot; null when it isn't a non-negative amount. */
export function parseShekels(value: string): number | null {
  const normalized = value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}
