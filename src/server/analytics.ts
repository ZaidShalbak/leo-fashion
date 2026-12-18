import "server-only";
import { cache } from "react";

import {
  discountCodeUsage,
  orderStatusCounts,
  profitSummary,
  revenueByDay,
  revenueByDeliveryZone,
  topProducts,
  type AnalyticsOrder,
  type AnalyticsReturn,
  type DailyRevenue,
  type DeliveryZoneRevenue,
  type DiscountCodeUsage,
  type OrderStatusCount,
  type ProfitSummary,
  type TopProduct,
} from "@/lib/analytics";
import { db } from "@/server/db";

export type {
  DailyRevenue,
  DeliveryZoneRevenue,
  DiscountCodeUsage,
  OrderStatusCount,
  ProfitSummary,
  TopProduct,
};

/**
 * Every order + item field the analytics need, fetched once per request —
 * wrapped in React's `cache()` (same pattern as `getCurrentUser` in
 * src/server/auth.ts) so the page's `Promise.all` shares one query.
 * Deliberately NOT `unstable_cache`: this is admin-only and must stay live.
 * The computations themselves live in src/lib/analytics.ts.
 */
const getOrdersForAnalytics = cache(async (): Promise<AnalyticsOrder[]> => {
  return db.order.findMany({
    select: {
      id: true,
      status: true,
      createdAt: true,
      subtotalCents: true,
      discountCents: true,
      deliveryZoneNameSnapshot: true,
      channel: true,
      discountCodeSnapshot: true,
      items: {
        select: {
          titleSnapshot: true,
          priceCents: true,
          quantity: true,
          costCentsSnapshot: true,
        },
      },
    },
  });
});

/** Every return, for subtracting refunds (see src/lib/analytics.ts). */
const getReturnsForAnalytics = cache(async (): Promise<AnalyticsReturn[]> => {
  return db.return.findMany({
    select: {
      createdAt: true,
      refundCents: true,
      order: { select: { channel: true, deliveryZoneNameSnapshot: true } },
      items: {
        select: {
          quantity: true,
          refundCents: true,
          restocked: true,
          orderItem: {
            select: { titleSnapshot: true, priceCents: true, costCentsSnapshot: true },
          },
        },
      },
    },
  });
});

/** Daily `{ date, revenue, profit }` for the last `days` days, zero-filled,
 * net of refunds on the day each return was made. */
export async function getRevenueByDay(days = 30): Promise<DailyRevenue[]> {
  const [orders, returns] = await Promise.all([getOrdersForAnalytics(), getReturnsForAnalytics()]);
  return revenueByDay(orders, returns, days);
}

/** Count of orders per status, all-time, cancelled included. */
export async function getOrderStatusCounts(): Promise<OrderStatusCount[]> {
  return orderStatusCounts(await getOrdersForAnalytics());
}

/** Best-selling products by revenue, net of returned units. */
export async function getTopProducts(limit = 10): Promise<TopProduct[]> {
  const [orders, returns] = await Promise.all([getOrdersForAnalytics(), getReturnsForAnalytics()]);
  return topProducts(orders, returns, limit);
}

/** Revenue by delivery zone, net of refunds; counter sales get their own bucket. */
export async function getRevenueByDeliveryZone(
  unknownZoneLabel: string,
  inStoreLabel: string
): Promise<DeliveryZoneRevenue[]> {
  const [orders, returns] = await Promise.all([getOrdersForAnalytics(), getReturnsForAnalytics()]);
  return revenueByDeliveryZone(orders, returns, unknownZoneLabel, inStoreLabel);
}

/** Usage of each discount code across non-cancelled orders. */
export async function getDiscountCodeUsage(): Promise<DiscountCodeUsage[]> {
  return discountCodeUsage(await getOrdersForAnalytics());
}

/** All-time revenue (net of refunds), cost, profit and margin. */
export async function getProfitSummary(): Promise<ProfitSummary> {
  const [orders, returns] = await Promise.all([getOrdersForAnalytics(), getReturnsForAnalytics()]);
  return profitSummary(orders, returns);
}
