// Pure money math for the in-store sale screen, shared by the client (live
// totals while staff build a sale) and createInStoreSale (the
// authoritative totals, recomputed from database prices). All integer
// agorot, per CLAUDE.md.

export type PosTotals = {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
};

/** A whole-sale percentage discount, rounded the same way discount codes are. */
export function calculatePosTotals(subtotalCents: number, discountPercent: number): PosTotals {
  const percent = Math.min(100, Math.max(0, Math.trunc(discountPercent)));
  const discountCents = Math.round((subtotalCents * percent) / 100);
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents };
}

/**
 * A whole-sale discount given as an amount, never more than the subtotal.
 * `discountPercent` is the share it works out to, for display only.
 */
export function calculatePosTotalsForAmount(
  subtotalCents: number,
  discountAmountCents: number
): PosTotals & { discountPercent: number } {
  const discountCents = Math.min(subtotalCents, Math.max(0, Math.trunc(discountAmountCents)));
  const discountPercent = subtotalCents > 0 ? (discountCents * 100) / subtotalCents : 0;
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents, discountPercent };
}

/**
 * The largest amount discount allowed under a percentage limit: the same
 * amount the limit's own percentage button gives, so the two never disagree.
 */
export function maxDiscountCents(subtotalCents: number, maxDiscountPercent: number): number {
  return calculatePosTotals(subtotalCents, maxDiscountPercent).discountCents;
}

/** A discount share for display: 13, 13.3 (one decimal, never "13.0"). */
export function formatDiscountPercent(percent: number): string {
  const rounded = Math.round(percent * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Change to hand back for a cash payment; null when not enough cash was given. */
export function calculateChangeCents(totalCents: number, cashReceivedCents: number): number | null {
  return cashReceivedCents >= totalCents ? cashReceivedCents - totalCents : null;
}

/** Quick "amount received" buttons for cash: exact, then the next round notes above the total. */
export function quickCashAmountsCents(totalCents: number): number[] {
  const amounts = new Set<number>([totalCents]);
  for (const step of [5000, 10000, 20000]) {
    // The next multiple strictly above the total (a round total still gets a bigger note).
    amounts.add(Math.floor(totalCents / step) * step + step);
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 4);
}
