import type { OrderStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";

const DEFAULT_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

// One colour per status, light background with dark text so the label
// stays readable: pending amber, processing blue, shipped purple,
// delivered green, cancelled red.
const STATUS_CLASS: Record<OrderStatus, string> = {
  pending: "border-transparent bg-amber-100 text-amber-900",
  processing: "border-transparent bg-blue-100 text-blue-900",
  shipped: "border-transparent bg-violet-100 text-violet-900",
  delivered: "border-transparent bg-green-100 text-green-900",
  cancelled: "border-transparent bg-red-100 text-red-900",
};

/**
 * Shared between the storefront (account order history, order detail) and
 * the admin orders list/detail. Takes an optional translated label map,
 * defaulting to English, so it never needs its own translation context.
 */
export function OrderStatusBadge({
  status,
  labels = DEFAULT_STATUS_LABEL,
}: {
  status: OrderStatus;
  labels?: Record<OrderStatus, string>;
}) {
  return (
    <Badge variant="outline" className={`rounded-full px-2.5 font-semibold ${STATUS_CLASS[status]}`}>
      {labels[status]}
    </Badge>
  );
}
