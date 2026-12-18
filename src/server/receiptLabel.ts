/**
 * The number a customer sees for an order: an in-store sale's receipt
 * number when it has one, otherwise the order number (last 8 characters
 * of the id) used online and for counter sales made before receipt
 * numbers existed.
 */
export function receiptLabel(order: { id: string; receiptNumber: number | null }): string {
  return order.receiptNumber !== null ? String(order.receiptNumber) : order.id.slice(-8).toUpperCase();
}
