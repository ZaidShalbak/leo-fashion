import type { FulfillmentMethod, OrderStatus } from "@prisma/client";


const ORDER_STATUSES: OrderStatus[] = ["pending", "processing", "shipped", "delivered", "cancelled"];

/**
 * Pickup orders reuse the normal status flow, but "shipped" means the
 * order is ready on the shop counter and "delivered" means the customer
 * collected it. Returns the `OrderStatus` translation key to show.
 */
export function orderStatusLabelKey(status: OrderStatus, fulfillment: FulfillmentMethod): string {
  if (fulfillment === "pickup") {
    if (status === "shipped") return "pickupShipped";
    if (status === "delivered") return "pickupDelivered";
  }
  return status;
}

/** Every status's label for one fulfillment method, for OrderStatusBadge. */
export function orderStatusLabels(
  t: (key: string) => string,
  fulfillment: FulfillmentMethod
): Record<OrderStatus, string> {
  return Object.fromEntries(
    ORDER_STATUSES.map((status) => [status, t(orderStatusLabelKey(status, fulfillment))])
  ) as Record<OrderStatus, string>;
}
