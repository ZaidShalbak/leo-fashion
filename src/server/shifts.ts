import "server-only";

import { db } from "@/server/db";
import { businessDayRange } from "@/lib/businessDay";

type Totals = { count: number; cents: number };

export type ShiftFigures = {
  /** cash/card: sales paid in full; credit: sold on credit (دين), whatever was paid on them. */
  sales: { count: number; totalCents: number; cash: Totals; card: Totals; credit: Totals };
  /** Money received towards credit sales (at the counter or later). */
  creditPayments: { cash: Totals; card: Totals };
  /** Money handed back; a return that only came off a debt isn't here. */
  refunds: { count: number; cash: Totals; card: Totals };
  /** Cash paid out of the drawer: expenses, and suppliers paid in cash. */
  cashOutCents: number;
  /** Cash the owner took out (سحب): off the drawer, not an expense. */
  withdrawals: Totals;
  /** Cash in − cash out: what the drawer should have gained. */
  cashNetCents: number;
};

/**
 * Counter sales, refunds and cash paid out recorded between two moments.
 * A shift's money is everything recorded while it was open, whatever date
 * an expense or purchase was written down for: that's when the cash left
 * the drawer.
 */
export async function getShiftFigures(start: Date, end: Date): Promise<ShiftFigures> {
  const createdAt = { gte: start, lt: end };
  const [sales, returns, expenses, purchases, payments, creditPayments, withdrawals] = await Promise.all([
    db.order.findMany({
      where: { channel: "in_store", createdAt },
      select: { subtotalCents: true, discountCents: true, paymentMethod: true },
    }),
    db.return.findMany({
      where: { createdAt },
      select: { refundCents: true, debtReducedCents: true, refundMethod: true },
    }),
    db.expense.aggregate({ where: { createdAt, method: "cash" }, _sum: { amountCents: true } }),
    db.purchase.aggregate({ where: { createdAt, paidMethod: "cash" }, _sum: { paidCents: true } }),
    db.supplierPayment.aggregate({ where: { createdAt, method: "cash" }, _sum: { amountCents: true } }),
    db.creditPayment.findMany({ where: { createdAt }, select: { amountCents: true, method: true } }),
    db.cashWithdrawal.aggregate({ where: { createdAt }, _sum: { amountCents: true }, _count: true }),
  ]);

  const figures: ShiftFigures = {
    sales: {
      count: 0,
      totalCents: 0,
      cash: { count: 0, cents: 0 },
      card: { count: 0, cents: 0 },
      credit: { count: 0, cents: 0 },
    },
    creditPayments: { cash: { count: 0, cents: 0 }, card: { count: 0, cents: 0 } },
    refunds: { count: 0, cash: { count: 0, cents: 0 }, card: { count: 0, cents: 0 } },
    cashOutCents:
      (expenses._sum.amountCents ?? 0) + (purchases._sum.paidCents ?? 0) + (payments._sum.amountCents ?? 0),
    withdrawals: { count: withdrawals._count, cents: withdrawals._sum.amountCents ?? 0 },
    cashNetCents: 0,
  };
  for (const sale of sales) {
    const total = sale.subtotalCents - sale.discountCents;
    figures.sales.count += 1;
    figures.sales.totalCents += total;
    const method =
      sale.paymentMethod === "credit"
        ? figures.sales.credit
        : sale.paymentMethod === "card"
          ? figures.sales.card
          : figures.sales.cash;
    method.count += 1;
    method.cents += total;
  }
  for (const payment of creditPayments) {
    const method = payment.method === "card" ? figures.creditPayments.card : figures.creditPayments.cash;
    method.count += 1;
    method.cents += payment.amountCents;
  }
  for (const ret of returns) {
    const paidOut = ret.refundCents - ret.debtReducedCents;
    if (paidOut <= 0) continue;
    figures.refunds.count += 1;
    const method = ret.refundMethod === "card" ? figures.refunds.card : figures.refunds.cash;
    method.count += 1;
    method.cents += paidOut;
  }
  figures.cashNetCents =
    figures.sales.cash.cents +
    figures.creditPayments.cash.cents -
    figures.refunds.cash.cents -
    figures.cashOutCents -
    figures.withdrawals.cents;
  return figures;
}

const shiftInclude = {
  user: { select: { name: true, email: true } },
  closedBy: { select: { name: true, email: true } },
} as const;

export type ShiftRow = {
  id: string;
  businessDate: string;
  number: number;
  userId: string | null;
  holder: string | null;
  openingCashCents: number;
  openedAt: Date;
  closedAt: Date | null;
  closedBy: string | null;
  countedCashCents: number | null;
  /** Frozen at closing; live (opening + figures so far) while open. */
  expectedCashCents: number;
  note: string | null;
  figures: ShiftFigures;
};

type ShiftWithPeople = NonNullable<Awaited<ReturnType<typeof findShift>>>;
function findShift(id: string) {
  return db.tillShift.findUnique({ where: { id }, include: shiftInclude });
}

async function toRow(shift: ShiftWithPeople): Promise<ShiftRow> {
  const figures = await getShiftFigures(shift.openedAt, shift.closedAt ?? new Date());
  const person = (p: { name: string | null; email: string } | null) => (p ? (p.name ?? p.email) : null);
  return {
    id: shift.id,
    businessDate: shift.businessDate,
    number: shift.number,
    userId: shift.userId,
    holder: person(shift.user),
    openingCashCents: shift.openingCashCents,
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    closedBy: person(shift.closedBy),
    countedCashCents: shift.countedCashCents,
    expectedCashCents: shift.expectedCashCents ?? shift.openingCashCents + figures.cashNetCents,
    note: shift.note,
    figures,
  };
}

/** The shift that is open now, if any (there is at most one). */
export async function getOpenShift(): Promise<ShiftRow | null> {
  const shift = await db.tillShift.findFirst({
    where: { closedAt: null },
    orderBy: { openedAt: "desc" },
    include: shiftInclude,
  });
  return shift ? toRow(shift) : null;
}

/** Every shift started on a shop day, in order. */
export async function getShiftsForDate(date: string): Promise<ShiftRow[]> {
  const shifts = await db.tillShift.findMany({
    where: { businessDate: date },
    orderBy: { number: "asc" },
    include: shiftInclude,
  });
  return Promise.all(shifts.map(toRow));
}

/**
 * Counter sales on a shop day that no shift covered (made while no shift
 * was open), so the day report can point them out.
 */
export async function getSalesOutsideShifts(date: string): Promise<Totals> {
  const { start, end } = businessDayRange(date);
  const [sales, shifts] = await Promise.all([
    db.order.findMany({
      where: { channel: "in_store", createdAt: { gte: start, lt: end } },
      select: { createdAt: true, subtotalCents: true, discountCents: true },
    }),
    db.tillShift.findMany({
      where: { openedAt: { lt: end }, OR: [{ closedAt: null }, { closedAt: { gt: start } }] },
      select: { openedAt: true, closedAt: true },
    }),
  ]);
  const now = new Date();
  const outside = sales.filter(
    (sale) => !shifts.some((s) => sale.createdAt >= s.openedAt && sale.createdAt < (s.closedAt ?? now))
  );
  return { count: outside.length, cents: outside.reduce((sum, s) => sum + s.subtotalCents - s.discountCents, 0) };
}

export type WithdrawalRow = {
  id: string;
  amountCents: number;
  note: string | null;
  recordedBy: string | null;
  createdAt: Date;
};

/** Cash the owner took out on a shop day, in order. */
export async function getWithdrawalsForDate(date: string): Promise<WithdrawalRow[]> {
  const rows = await db.cashWithdrawal.findMany({
    where: { businessDate: date },
    orderBy: { createdAt: "asc" },
    include: { recordedBy: { select: { name: true, email: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    amountCents: row.amountCents,
    note: row.note,
    recordedBy: row.recordedBy ? (row.recordedBy.name ?? row.recordedBy.email) : null,
    createdAt: row.createdAt,
  }));
}

/** What the next shift probably starts with: the last count. */
export async function getSuggestedOpeningCents(): Promise<number | null> {
  const last = await db.tillShift.findFirst({
    where: { closedAt: { not: null } },
    orderBy: { closedAt: "desc" },
    select: { countedCashCents: true },
  });
  return last?.countedCashCents ?? null;
}

export { findShift, toRow };
