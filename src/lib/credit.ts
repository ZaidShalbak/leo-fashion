// Credit sales (دين): a counter sale paid later, in parts. Pure helpers
// shared by the sale screen, the debts page, returns and the reports.

/** What's still owed on a credit sale. Never below 0. */
export function creditBalanceCents(
  totalCents: number,
  paidCents: readonly number[],
  debtReducedCents: readonly number[] = []
): number {
  const sum = (values: readonly number[]) => values.reduce((total, v) => total + v, 0);
  return Math.max(0, totalCents - sum(paidCents) - sum(debtReducedCents));
}

/**
 * A return on a credit sale first comes off what the customer still owes;
 * only the rest is handed back in cash or card.
 */
export function splitReturnValue(
  returnValueCents: number,
  balanceCents: number
): { debtReducedCents: number; paidOutCents: number } {
  const debtReducedCents = Math.min(Math.max(0, balanceCents), Math.max(0, returnValueCents));
  return { debtReducedCents, paidOutCents: returnValueCents - debtReducedCents };
}
