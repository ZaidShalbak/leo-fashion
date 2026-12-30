import "server-only";

import { db } from "@/server/db";
import { receiptLabel } from "@/server/receiptLabel";
import { creditBalanceCents } from "@/lib/credit";

export type CreditSaleRow = {
  orderId: string;
  label: string;
  createdAt: Date;
  customerName: string;
  customerPhone: string | null;
  soldBy: string | null;
  totalCents: number;
  paidCents: number;
  /** Returned items taken off the debt. */
  returnedCents: number;
  balanceCents: number;
  payments: { id: string; amountCents: number; method: string; createdAt: Date; receivedBy: string | null }[];
};

/** Credit sales (Order.paymentMethod = credit), newest first, with what's still owed. */
export async function getCreditSales(): Promise<CreditSaleRow[]> {
  const orders = await db.order.findMany({
    where: { paymentMethod: "credit" },
    orderBy: { createdAt: "desc" },
    include: {
      soldBy: { select: { name: true, email: true } },
      creditPayments: {
        orderBy: { createdAt: "asc" },
        include: { receivedBy: { select: { name: true, email: true } } },
      },
      returns: { select: { debtReducedCents: true } },
    },
  });
  const person = (p: { name: string | null; email: string } | null) => (p ? (p.name ?? p.email) : null);

  return orders.map((order) => {
    const totalCents = order.subtotalCents - order.discountCents;
    const paid = order.creditPayments.map((p) => p.amountCents);
    const returned = order.returns.map((r) => r.debtReducedCents);
    return {
      orderId: order.id,
      label: receiptLabel(order),
      createdAt: order.createdAt,
      customerName: order.shippingName,
      customerPhone: order.shippingPhone,
      soldBy: person(order.soldBy),
      totalCents,
      paidCents: paid.reduce((a, b) => a + b, 0),
      returnedCents: returned.reduce((a, b) => a + b, 0),
      balanceCents: creditBalanceCents(totalCents, paid, returned),
      payments: order.creditPayments.map((p) => ({
        id: p.id,
        amountCents: p.amountCents,
        method: p.method,
        createdAt: p.createdAt,
        receivedBy: person(p.receivedBy),
      })),
    };
  });
}

/** One credit sale's figures, for the receipt and the order page. */
export async function getCreditStatus(
  orderId: string
): Promise<{ paidCents: number; balanceCents: number } | null> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      creditPayments: { select: { amountCents: true } },
      returns: { select: { debtReducedCents: true } },
    },
  });
  if (!order || order.paymentMethod !== "credit") return null;
  const paid = order.creditPayments.map((p) => p.amountCents);
  return {
    paidCents: paid.reduce((a, b) => a + b, 0),
    balanceCents: creditBalanceCents(
      order.subtotalCents - order.discountCents,
      paid,
      order.returns.map((r) => r.debtReducedCents)
    ),
  };
}
