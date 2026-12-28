import "server-only";

import type { User } from "@prisma/client";

import { db } from "@/server/db";
import {
  DEFAULT_SHOP_ADDRESS,
  DEFAULT_SHOP_MAPS_URL,
  DEFAULT_SHOP_WHATSAPP,
  type ShopInfo,
} from "@/lib/shop";

export const STORE_SETTINGS_ID = "singleton";

// Same as the column default in schema.prisma, for a database without the
// settings row yet.
const DEFAULT_RECEIPT_NOTE = "تبديل خلال 3 أيام";

export type StoreSettings = {
  salesPageVisible: boolean;
  posMaxStaffDiscountPercent: number;
  posReturnWindowDays: number;
  pickupEnabled: boolean;
  /** Printed at the bottom of counter receipts; null prints nothing. */
  receiptNote: string | null;
  /** Shop details with the built-in defaults already filled in. */
  shop: ShopInfo;
  /** The raw admin-entered values (null = using the default), for the settings form. */
  shopOverrides: {
    address: string | null;
    hours: string | null;
    whatsApp: string | null;
    mapsUrl: string | null;
  };
};

const DEFAULT_SETTINGS: StoreSettings = {
  salesPageVisible: true,
  posMaxStaffDiscountPercent: 20,
  posReturnWindowDays: 14,
  pickupEnabled: true,
  receiptNote: DEFAULT_RECEIPT_NOTE,
  shop: {
    address: DEFAULT_SHOP_ADDRESS,
    hours: null,
    whatsApp: DEFAULT_SHOP_WHATSAPP,
    mapsUrl: DEFAULT_SHOP_MAPS_URL,
  },
  shopOverrides: { address: null, hours: null, whatsApp: null, mapsUrl: null },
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
        pickupEnabled: row.pickupEnabled,
        receiptNote: row.receiptNote || null,
        shop: {
          address: row.shopAddress || DEFAULT_SHOP_ADDRESS,
          hours: row.shopHours || null,
          whatsApp: row.shopWhatsApp || DEFAULT_SHOP_WHATSAPP,
          mapsUrl: row.shopMapsUrl || DEFAULT_SHOP_MAPS_URL,
        },
        shopOverrides: {
          address: row.shopAddress,
          hours: row.shopHours,
          whatsApp: row.shopWhatsApp,
          mapsUrl: row.shopMapsUrl,
        },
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
