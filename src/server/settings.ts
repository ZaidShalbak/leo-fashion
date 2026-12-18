import "server-only";

import type { User } from "@prisma/client";

import { db } from "@/server/db";

export const STORE_SETTINGS_ID = "singleton";

export type StoreSettings = {
  salesPageVisible: boolean;
  posMaxStaffDiscountPercent: number;
  posReturnWindowDays: number;
};

const DEFAULT_SETTINGS: StoreSettings = {
  salesPageVisible: true,
  posMaxStaffDiscountPercent: 20,
  posReturnWindowDays: 14,
};

/**
 * Reads the single StoreSettings row, defaulting in memory when it
 * doesn't exist yet (a fresh database, or one that hasn't had a setting
 * changed since this table was added) — deliberately never writes on a
 * plain read, so an ordinary storefront page view can't trigger a write.
 * The row only actually gets created by updateStoreSettings (see
 * src/server/actions/admin/settings.ts), the first time an admin changes
 * something. Not cached (unlike src/server/queries.ts's catalog reads) —
 * a single-row primary-key lookup is already cheap, and a store owner
 * flipping this expects the storefront to reflect it immediately, not up
 * to 60s later.
 */
export async function getStoreSettings(): Promise<StoreSettings> {
  const row = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID } });
  return row
    ? {
        salesPageVisible: row.salesPageVisible,
        posMaxStaffDiscountPercent: row.posMaxStaffDiscountPercent,
        posReturnWindowDays: row.posReturnWindowDays,
      }
    : DEFAULT_SETTINGS;
}

/** The highest discount % this user may give at the counter: 100 for admins. */
export async function getPosMaxDiscountPercent(user: Pick<User, "role">): Promise<number> {
  if (user.role === "admin") return 100;
  return (await getStoreSettings()).posMaxStaffDiscountPercent;
}

/** Days after a sale this user may still process a return: null (no limit) for admins. */
export async function getReturnWindowDays(user: Pick<User, "role">): Promise<number | null> {
  if (user.role === "admin") return null;
  return (await getStoreSettings()).posReturnWindowDays;
}
