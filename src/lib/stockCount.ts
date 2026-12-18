// Stock counts from the phone scanner (see applyStockCount in
// src/server/actions/admin/scan.ts).

/**
 * The stock to set after counting `counted` units of an item whose website
 * stock was `baseline` when it was first scanned and is `current` now.
 * Sales and returns made while the count was in progress (current −
 * baseline) are carried over instead of being overwritten by the count.
 */
export function stockAfterCount(counted: number, baseline: number, current: number): number {
  return Math.max(0, counted + (current - baseline));
}
