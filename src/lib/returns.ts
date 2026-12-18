// Refund maths for returns (see createReturn in
// src/server/actions/admin/returns.ts). Pure so the returns screen can
// preview exactly what the server will refund.

export type RefundableLine = { id: string; priceCents: number; quantity: number };

/**
 * What the customer actually paid for each line: its price × quantity,
 * minus its share of the order's discount. The discount is split in
 * proportion to each line's amount, with leftover agorot handed out by
 * largest remainder, so the lines always add up to subtotal − discount
 * exactly. The delivery fee is never part of it.
 */
export function lineNetCents(lines: RefundableLine[], discountCents: number): Map<string, number> {
  const gross = lines.map((line) => line.priceCents * line.quantity);
  const subtotal = gross.reduce((sum, value) => sum + value, 0);
  const result = new Map<string, number>();
  if (subtotal === 0 || discountCents <= 0) {
    lines.forEach((line, i) => result.set(line.id, gross[i]));
    return result;
  }
  const discount = Math.min(discountCents, subtotal);
  const shares = gross.map((value) => (value * discount) / subtotal);
  const floors = shares.map(Math.floor);
  let leftover = discount - floors.reduce((sum, value) => sum + value, 0);
  const order = shares
    .map((share, i) => ({ i, remainder: share - floors[i] }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of order) {
    if (leftover <= 0) break;
    floors[i] += 1;
    leftover -= 1;
  }
  lines.forEach((line, i) => result.set(line.id, gross[i] - floors[i]));
  return result;
}

/**
 * The refund for returning `returning` more units of a line whose units
 * cost `netCents` in total, `alreadyReturned` of them returned before.
 * Worked out as the difference of two cumulative amounts, so returning a
 * line's units one at a time refunds exactly the same total as returning
 * them all at once.
 */
export function refundCentsFor(
  netCents: number,
  quantity: number,
  alreadyReturned: number,
  returning: number
): number {
  if (quantity <= 0 || returning <= 0) return 0;
  const upTo = (units: number) => Math.round((netCents * units) / quantity);
  return upTo(alreadyReturned + returning) - upTo(alreadyReturned);
}

/** Whether a sale made at `soldAt` can still be returned at `now`. */
export function isWithinReturnWindow(soldAt: Date, now: Date, windowDays: number): boolean {
  return now.getTime() - soldAt.getTime() <= windowDays * 24 * 60 * 60 * 1000;
}

/**
 * Turns what was typed or scanned into a receipt lookup: digits are an
 * in-store receipt number; 8 letters/digits are the order number shown
 * online and in the admin (the last 8 characters of the order id).
 */
export function parseReceiptCode(
  normalized: string
): { kind: "receipt"; number: number } | { kind: "order"; suffix: string } | null {
  if (/^\d{1,9}$/.test(normalized)) return { kind: "receipt", number: Number(normalized) };
  if (/^[A-Z0-9]{8}$/.test(normalized)) return { kind: "order", suffix: normalized.toLowerCase() };
  return null;
}
