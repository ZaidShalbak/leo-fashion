import "server-only";

import { db } from "@/server/db";
import { businessDayRange } from "@/lib/businessDay";

type MethodTotals = { count: number; cents: number };

export type DayReport = {
  date: string;
  inStore: {
    count: number;
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    cash: MethodTotals;
    card: MethodTotals;
    /** Sold on credit (دين): counted in totalCents, not in cash/card. */
    credit: MethodTotals;
  };
  /** Money received that day towards credit sales, at the counter or later. */
  creditPayments: { cash: MethodTotals; card: MethodTotals };
  /**
   * refundCents is the value of what came back (subtracted from net);
   * cash/card is what was handed back; debtReducedCents came off debts.
   */
  returns: {
    count: number;
    units: number;
    refundCents: number;
    debtReducedCents: number;
    cash: MethodTotals;
    card: MethodTotals;
  };
  /** In-store sales minus refunds paid out that day. */
  netCents: number;
  /** Cash paid out of the drawer that day: expenses and supplier payments. */
  cashOut: { expensesCents: number; suppliersCents: number; totalCents: number };
  /** Cash the owner took out of the drawer that day (not an expense). */
  withdrawalsCents: number;
  /** Cash taken − cash refunded − cash paid out − withdrawals: what the drawer should have gained. */
  cashNetCents: number;
  byStaff: {
    userId: string | null;
    name: string | null;
    salesCount: number;
    salesCents: number;
    returnsCount: number;
    refundCents: number;
  }[];
  /** Online orders placed that day (not cancelled), shown separately. */
  online: { count: number; totalCents: number };
};

function emptyTotals(): MethodTotals {
  return { count: 0, cents: 0 };
}

/**
 * The figures for one shop day (see src/lib/businessDay.ts). Always
 * computed live from orders, returns and cash paid out (expenses and
 * supplier payments dated that day); a till closing freezes only the
 * expected cash it was counted against.
 */
export async function getDayReport(date: string): Promise<DayReport> {
  const { start, end } = businessDayRange(date);
  const createdAt = { gte: start, lt: end };

  const [sales, returns, online, cashExpenses, cashPurchases, cashPayments, creditPayments, withdrawals] =
    await Promise.all([
    db.order.findMany({
      where: { channel: "in_store", createdAt },
      select: {
        subtotalCents: true,
        discountCents: true,
        paymentMethod: true,
        soldByUserId: true,
        soldBy: { select: { name: true, email: true } },
      },
    }),
    db.return.findMany({
      where: { createdAt },
      select: {
        refundCents: true,
        debtReducedCents: true,
        refundMethod: true,
        processedByUserId: true,
        processedBy: { select: { name: true, email: true } },
        items: { select: { quantity: true } },
      },
    }),
    db.order.findMany({
      where: { channel: "online", createdAt, status: { not: "cancelled" } },
      select: { subtotalCents: true, discountCents: true, deliveryFeeCents: true },
    }),
    db.expense.aggregate({ where: { expenseDate: date, method: "cash" }, _sum: { amountCents: true } }),
    db.purchase.aggregate({ where: { purchaseDate: date, paidMethod: "cash" }, _sum: { paidCents: true } }),
    db.supplierPayment.aggregate({ where: { paidDate: date, method: "cash" }, _sum: { amountCents: true } }),
    db.creditPayment.findMany({ where: { createdAt }, select: { amountCents: true, method: true } }),
    db.cashWithdrawal.aggregate({ where: { businessDate: date }, _sum: { amountCents: true } }),
  ]);
  const withdrawalsCents = withdrawals._sum.amountCents ?? 0;
  const cashOut = {
    expensesCents: cashExpenses._sum.amountCents ?? 0,
    suppliersCents: (cashPurchases._sum.paidCents ?? 0) + (cashPayments._sum.amountCents ?? 0),
    totalCents: 0,
  };
  cashOut.totalCents = cashOut.expensesCents + cashOut.suppliersCents;

  const inStore = {
    count: 0,
    subtotalCents: 0,
    discountCents: 0,
    totalCents: 0,
    cash: emptyTotals(),
    card: emptyTotals(),
    credit: emptyTotals(),
  };
  const received = { cash: emptyTotals(), card: emptyTotals() };
  for (const payment of creditPayments) {
    const method = payment.method === "card" ? received.card : received.cash;
    method.count += 1;
    method.cents += payment.amountCents;
  }
  const staff = new Map<string, DayReport["byStaff"][number]>();
  const staffRow = (userId: string | null, person: { name: string | null; email: string } | null) => {
    const key = userId ?? "";
    let row = staff.get(key);
    if (!row) {
      row = {
        userId,
        name: person ? (person.name ?? person.email) : null,
        salesCount: 0,
        salesCents: 0,
        returnsCount: 0,
        refundCents: 0,
      };
      staff.set(key, row);
    }
    return row;
  };

  for (const sale of sales) {
    const total = sale.subtotalCents - sale.discountCents;
    inStore.count += 1;
    inStore.subtotalCents += sale.subtotalCents;
    inStore.discountCents += sale.discountCents;
    inStore.totalCents += total;
    const method =
      sale.paymentMethod === "credit"
        ? inStore.credit
        : sale.paymentMethod === "card"
          ? inStore.card
          : inStore.cash;
    method.count += 1;
    method.cents += total;
    const row = staffRow(sale.soldByUserId, sale.soldBy);
    row.salesCount += 1;
    row.salesCents += total;
  }

  const refunds = {
    count: 0,
    units: 0,
    refundCents: 0,
    debtReducedCents: 0,
    cash: emptyTotals(),
    card: emptyTotals(),
  };
  for (const ret of returns) {
    refunds.count += 1;
    refunds.units += ret.items.reduce((sum, item) => sum + item.quantity, 0);
    refunds.refundCents += ret.refundCents;
    refunds.debtReducedCents += ret.debtReducedCents;
    const paidOut = ret.refundCents - ret.debtReducedCents;
    if (paidOut > 0) {
      const method = ret.refundMethod === "card" ? refunds.card : refunds.cash;
      method.count += 1;
      method.cents += paidOut;
    }
    const row = staffRow(ret.processedByUserId, ret.processedBy);
    row.returnsCount += 1;
    row.refundCents += ret.refundCents;
  }

  return {
    date,
    inStore,
    creditPayments: received,
    returns: refunds,
    netCents: inStore.totalCents - refunds.refundCents,
    cashOut,
    withdrawalsCents,
    cashNetCents:
      inStore.cash.cents + received.cash.cents - refunds.cash.cents - cashOut.totalCents - withdrawalsCents,
    byStaff: [...staff.values()].sort((a, b) => b.salesCents - a.salesCents),
    online: {
      count: online.length,
      totalCents: online.reduce(
        (sum, o) => sum + o.subtotalCents - o.discountCents + (o.deliveryFeeCents ?? 0),
        0
      ),
    },
  };
}
