import "server-only";

import { db } from "@/server/db";
import { businessDayRange } from "@/lib/businessDay";
import { financeReport, periodRange, supplierBalanceCents, type FinanceReport, type ReportPeriod } from "@/lib/finance";

/** Profit and loss for a day, month or year (see src/lib/finance.ts). */
export async function getFinanceReport(period: ReportPeriod, date: string): Promise<FinanceReport> {
  const { from, to } = periodRange(period, date);
  const createdAt = { gte: businessDayRange(from).start, lt: businessDayRange(to).end };
  const [orders, returns, expenses, purchases, payments] = await Promise.all([
    db.order.findMany({
      where: { createdAt, status: { not: "cancelled" } },
      select: {
        createdAt: true,
        status: true,
        channel: true,
        subtotalCents: true,
        discountCents: true,
        items: { select: { quantity: true, costCentsSnapshot: true } },
      },
    }),
    db.return.findMany({
      where: { createdAt },
      select: {
        createdAt: true,
        refundCents: true,
        items: {
          select: { quantity: true, restocked: true, orderItem: { select: { costCentsSnapshot: true } } },
        },
      },
    }),
    db.expense.findMany({
      where: { expenseDate: { gte: from, lte: to } },
      select: { expenseDate: true, category: true, amountCents: true },
    }),
    db.purchase.findMany({
      where: { purchaseDate: { gte: from, lte: to } },
      select: { purchaseDate: true, totalCents: true, paidCents: true },
    }),
    db.supplierPayment.findMany({
      where: { paidDate: { gte: from, lte: to } },
      select: { paidDate: true, amountCents: true },
    }),
  ]);
  return financeReport(period, date, { orders, returns, expenses, purchases, payments });
}

export type SupplierSummary = {
  id: string;
  name: string;
  phone: string | null;
  boughtCents: number;
  paidCents: number;
  owedCents: number;
  lastPurchaseDate: string | null;
};

/** Every supplier with what was bought, paid and is still owed, all-time. */
export async function getSupplierSummaries(): Promise<SupplierSummary[]> {
  const suppliers = await db.supplier.findMany({
    orderBy: { name: "asc" },
    include: {
      purchases: { select: { totalCents: true, paidCents: true, purchaseDate: true } },
      payments: { select: { amountCents: true } },
    },
  });
  return suppliers.map((s) => {
    const boughtCents = s.purchases.reduce((sum, p) => sum + p.totalCents, 0);
    const owedCents = supplierBalanceCents(s.purchases, s.payments);
    return {
      id: s.id,
      name: s.name,
      phone: s.phone,
      boughtCents,
      paidCents: boughtCents - owedCents,
      owedCents,
      lastPurchaseDate: s.purchases.map((p) => p.purchaseDate).sort().at(-1) ?? null,
    };
  });
}

/** Total still owed to all suppliers. */
export async function getTotalOwedToSuppliers(): Promise<number> {
  const [purchases, payments] = await Promise.all([
    db.purchase.aggregate({ _sum: { totalCents: true, paidCents: true } }),
    db.supplierPayment.aggregate({ _sum: { amountCents: true } }),
  ]);
  return (
    (purchases._sum.totalCents ?? 0) - (purchases._sum.paidCents ?? 0) - (payments._sum.amountCents ?? 0)
  );
}

/** Cash the owner took out of the drawer in a period: shown apart, not a cost. */
export async function getWithdrawalsTotal(period: ReportPeriod, date: string): Promise<number> {
  const { from, to } = periodRange(period, date);
  const sum = await db.cashWithdrawal.aggregate({
    where: { businessDate: { gte: from, lte: to } },
    _sum: { amountCents: true },
  });
  return sum._sum.amountCents ?? 0;
}
