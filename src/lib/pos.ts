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
