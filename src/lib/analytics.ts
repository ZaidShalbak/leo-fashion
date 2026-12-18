// Pure analytics computations over orders and returns, kept separate from
// the database read in src/server/analytics.ts so they can be unit-tested.
//
// Returns: a return never changes its original order (see createReturn), so
// every figure here subtracts refunds explicitly:
// - revenue loses the refunded amount (what the customer actually paid,
//   discount included), dated by the return, not the sale, so a day's
//   figure matches the end-of-day report;
// - cost comes back only for units put back into stock: a restocked item
//   is inventory again, a damaged one is a loss.

import type { OrderChannel, OrderStatus } from "@prisma/client";

export type AnalyticsOrder = {
  id: string;
  status: OrderStatus;
  createdAt: Date;
  subtotalCents: number;
  discountCents: number;
  deliveryZoneNameSnapshot: string | null;
  channel: OrderChannel;
  discountCodeSnapshot: string | null;
  items: {
    titleSnapshot: string;
    priceCents: number;
    quantity: number;
    costCentsSnapshot: number | null;
  }[];
};

export type AnalyticsReturn = {
  createdAt: Date;
  refundCents: number;
  order: {
    channel: OrderChannel;
    deliveryZoneNameSnapshot: string | null;
  };
  items: {
    quantity: number;
    refundCents: number;
    restocked: boolean;
    orderItem: {
      titleSnapshot: string;
      priceCents: number;
      costCentsSnapshot: number | null;
    };
  }[];
};

// A cancelled order was never actually fulfilled — every revenue/profit
// figure excludes it. The order-status breakdown is the one exception
// (see orderStatusCounts), since that's operational visibility.
function isRevenueEligible(order: AnalyticsOrder): boolean {
  return order.status !== "cancelled";
}

// Merchandise revenue only — deliberately excludes deliveryFeeCents (a
// pass-through with no cost-of-goods, folding it in would distort margin).
function orderRevenueCents(order: AnalyticsOrder): number {
  return order.subtotalCents - order.discountCents;
}

// Items with no recorded cost contribute 0 (unknown, not free).
function orderKnownCostCents(order: AnalyticsOrder): number {
  let cost = 0;
  for (const item of order.items) {
    if (item.costCentsSnapshot != null) cost += item.costCentsSnapshot * item.quantity;
  }
  return cost;
}

/** Cost that comes back with a return: restocked units with a known cost. */
export function returnRecoveredCostCents(ret: AnalyticsReturn): number {
  let cost = 0;
  for (const item of ret.items) {
    if (item.restocked && item.orderItem.costCentsSnapshot != null) {
      cost += item.orderItem.costCentsSnapshot * item.quantity;
    }
  }
  return cost;
}

/** Profit lost to a return: the refund, less the cost of what went back on the shelf. */
function returnProfitImpactCents(ret: AnalyticsReturn): number {
  return ret.refundCents - returnRecoveredCostCents(ret);
}

export type DailyRevenue = { date: string; revenue: number; profit: number };

export function revenueByDay(
  orders: AnalyticsOrder[],
  returns: AnalyticsReturn[],
  days: number,
  now: Date = new Date()
): DailyRevenue[] {
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));

  const byDate = new Map<string, DailyRevenue>();
  for (let i = 0; i < days; i++) {
    const d = new Date(cutoff);
    d.setDate(d.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    byDate.set(key, { date: key, revenue: 0, profit: 0 });
  }

  for (const order of orders) {
    if (!isRevenueEligible(order) || order.createdAt < cutoff) continue;
    const bucket = byDate.get(order.createdAt.toISOString().slice(0, 10));
    if (!bucket) continue;
    const revenue = orderRevenueCents(order);
    bucket.revenue += revenue;
    bucket.profit += revenue - orderKnownCostCents(order);
  }

  for (const ret of returns) {
    if (ret.createdAt < cutoff) continue;
    const bucket = byDate.get(ret.createdAt.toISOString().slice(0, 10));
    if (!bucket) continue;
    bucket.revenue -= ret.refundCents;
    bucket.profit -= returnProfitImpactCents(ret);
  }

  return Array.from(byDate.values());
}

export type OrderStatusCount = { status: OrderStatus; count: number };

export function orderStatusCounts(orders: AnalyticsOrder[]): OrderStatusCount[] {
  const counts = new Map<OrderStatus, number>();
  for (const order of orders) {
    counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
}

export type TopProduct = { title: string; quantity: number; revenueCents: number };

/** Best sellers by revenue, net of returned units. Grouped by title
 * snapshot, at list price per unit (before order-level discounts), so a
 * returned unit is taken off at the same price it was counted at. */
export function topProducts(
  orders: AnalyticsOrder[],
  returns: AnalyticsReturn[],
  limit: number
): TopProduct[] {
  const byTitle = new Map<string, TopProduct>();
  const add = (title: string, quantity: number, revenueCents: number) => {
    const existing = byTitle.get(title);
    if (existing) {
      existing.quantity += quantity;
      existing.revenueCents += revenueCents;
    } else {
      byTitle.set(title, { title, quantity, revenueCents });
    }
  };

  for (const order of orders) {
    if (!isRevenueEligible(order)) continue;
    for (const item of order.items) {
      add(item.titleSnapshot, item.quantity, item.priceCents * item.quantity);
    }
  }
  for (const ret of returns) {
    for (const item of ret.items) {
      add(
        item.orderItem.titleSnapshot,
        -item.quantity,
        -item.orderItem.priceCents * item.quantity
      );
    }
  }

  return Array.from(byTitle.values())
    .filter((p) => p.quantity > 0)
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, limit);
}

export type DeliveryZoneRevenue = { zoneName: string; revenueCents: number };

export function revenueByDeliveryZone(
  orders: AnalyticsOrder[],
  returns: AnalyticsReturn[],
  unknownZoneLabel: string,
  inStoreLabel: string
): DeliveryZoneRevenue[] {
  const zoneOf = (o: { channel: OrderChannel; deliveryZoneNameSnapshot: string | null }) =>
    // Counter sales have no delivery: their own bucket, not "unknown zone".
    o.channel === "in_store" ? inStoreLabel : (o.deliveryZoneNameSnapshot ?? unknownZoneLabel);

  const byZone = new Map<string, number>();
  for (const order of orders) {
    if (!isRevenueEligible(order)) continue;
    const zone = zoneOf(order);
    byZone.set(zone, (byZone.get(zone) ?? 0) + orderRevenueCents(order));
  }
  for (const ret of returns) {
    const zone = zoneOf(ret.order);
    byZone.set(zone, (byZone.get(zone) ?? 0) - ret.refundCents);
  }

  return Array.from(byZone.entries())
    .map(([zoneName, revenueCents]) => ({ zoneName, revenueCents }))
    .filter((row) => row.revenueCents > 0)
    .sort((a, b) => b.revenueCents - a.revenueCents);
}

export type DiscountCodeUsage = { code: string; orderCount: number; totalDiscountCents: number };

export function discountCodeUsage(orders: AnalyticsOrder[]): DiscountCodeUsage[] {
  const byCode = new Map<string, DiscountCodeUsage>();
  for (const order of orders) {
    if (!isRevenueEligible(order) || !order.discountCodeSnapshot) continue;
    const existing = byCode.get(order.discountCodeSnapshot);
    if (existing) {
      existing.orderCount += 1;
      existing.totalDiscountCents += order.discountCents;
    } else {
      byCode.set(order.discountCodeSnapshot, {
        code: order.discountCodeSnapshot,
        orderCount: 1,
        totalDiscountCents: order.discountCents,
      });
    }
  }
  return Array.from(byCode.values()).sort((a, b) => b.orderCount - a.orderCount);
}

export type ProfitSummary = {
  /** Net of refunds. */
  revenueCents: number;
  /** Total refunded on returns (already subtracted from revenueCents). */
  refundCents: number;
  /** Known cost of goods sold, less the cost of units restocked by returns. */
  costCents: number;
  profitCents: number;
  marginPercent: number | null;
  orderCount: number;
  itemsWithCost: number;
  itemsTotal: number;
};

export function profitSummary(
  orders: AnalyticsOrder[],
  returns: AnalyticsReturn[]
): ProfitSummary {
  let grossRevenueCents = 0;
  let costCents = 0;
  let orderCount = 0;
  let itemsWithCost = 0;
  let itemsTotal = 0;

  for (const order of orders) {
    if (!isRevenueEligible(order)) continue;
    orderCount += 1;
    grossRevenueCents += orderRevenueCents(order);
    costCents += orderKnownCostCents(order);
    for (const item of order.items) {
      itemsTotal += 1;
      if (item.costCentsSnapshot != null) itemsWithCost += 1;
    }
  }

  let refundCents = 0;
  for (const ret of returns) {
    refundCents += ret.refundCents;
    costCents -= returnRecoveredCostCents(ret);
  }

  const revenueCents = grossRevenueCents - refundCents;
  const profitCents = revenueCents - costCents;
  return {
    revenueCents,
    refundCents,
    costCents,
    profitCents,
    marginPercent: revenueCents > 0 ? (profitCents / revenueCents) * 100 : null,
    orderCount,
    itemsWithCost,
    itemsTotal,
  };
}
