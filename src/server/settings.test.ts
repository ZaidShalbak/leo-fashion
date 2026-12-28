// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SHOP_ADDRESS, DEFAULT_SHOP_MAPS_URL, DEFAULT_SHOP_WHATSAPP } from "@/lib/shop";

vi.mock("server-only", () => ({}));
const findUnique = vi.hoisted(() => vi.fn());
vi.mock("@/server/db", () => ({ db: { storeSettings: { findUnique } } }));

const { getPosMaxDiscountPercent, getReturnWindowDays, getStoreSettings } = await import("./settings");

describe("getPosMaxDiscountPercent", () => {
  it("doesn't limit admins", async () => {
    findUnique.mockResolvedValue({ salesPageVisible: true, posMaxStaffDiscountPercent: 10 });
    expect(await getPosMaxDiscountPercent({ role: "admin" })).toBe(100);
  });

  it("uses the stored limit for staff", async () => {
    findUnique.mockResolvedValue({ salesPageVisible: true, posMaxStaffDiscountPercent: 10 });
    expect(await getPosMaxDiscountPercent({ role: "staff" })).toBe(10);
  });

  it("defaults to 20% before any setting is saved", async () => {
    findUnique.mockResolvedValue(null);
    expect(await getPosMaxDiscountPercent({ role: "staff" })).toBe(20);
    expect(await getStoreSettings()).toEqual({
      salesPageVisible: true,
      posMaxStaffDiscountPercent: 20,
      posReturnWindowDays: 14,
      pickupEnabled: true,
      receiptNote: "تبديل خلال 3 أيام",
      shop: {
        address: DEFAULT_SHOP_ADDRESS,
        hours: null,
        whatsApp: DEFAULT_SHOP_WHATSAPP,
        mapsUrl: DEFAULT_SHOP_MAPS_URL,
      },
      shopOverrides: { address: null, hours: null, whatsApp: null, mapsUrl: null },
    });
  });
});

describe("shop details", () => {
  it("uses the saved values and falls back to the defaults for blank ones", async () => {
    findUnique.mockResolvedValue({
      salesPageVisible: true,
      posMaxStaffDiscountPercent: 20,
      posReturnWindowDays: 14,
      pickupEnabled: false,
      shopAddress: "Jenin, Main St",
      shopHours: null,
      shopWhatsApp: "972599123456",
      shopMapsUrl: null,
    });
    const settings = await getStoreSettings();
    expect(settings.pickupEnabled).toBe(false);
    expect(settings.shop).toEqual({
      address: "Jenin, Main St",
      hours: null,
      whatsApp: "972599123456",
      mapsUrl: DEFAULT_SHOP_MAPS_URL,
    });
  });
});

describe("getReturnWindowDays", () => {
  it("doesn't limit admins and uses the stored window for staff", async () => {
    findUnique.mockResolvedValue({ salesPageVisible: true, posMaxStaffDiscountPercent: 20, posReturnWindowDays: 7 });
    expect(await getReturnWindowDays({ role: "admin" })).toBeNull();
    expect(await getReturnWindowDays({ role: "staff" })).toBe(7);
  });

  it("defaults to 14 days", async () => {
    findUnique.mockResolvedValue(null);
    expect(await getReturnWindowDays({ role: "staff" })).toBe(14);
  });
});
