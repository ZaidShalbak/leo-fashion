// @vitest-environment node
//
// Integration test against the real database (DATABASE_URL from .env),
// same setup as order.guest-checkout.test.ts: "reserve online, pick up in
// the shop" orders placed through placeOrder.
import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetCurrentUser = vi.fn();
vi.mock("@/server/auth", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

// getCurrentCart (cart.ts, imported by order.ts) reads the guest cart via
// this cookie when there's no signed-in user — see cart.test.ts for the
// same mock shape.
const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => {
      cookieJar.set(name, value);
    },
  }),
}));

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const mockSendAdminNewOrderEmail = vi.fn().mockResolvedValue(undefined);
vi.mock("@/server/email", () => ({
  sendAdminNewOrderEmail: (...args: unknown[]) => mockSendAdminNewOrderEmail(...args),
}));

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("use-intl/core");
  const en = (await import("../../../messages/en.json")).default;
  return {
    getTranslations: async (arg?: string | { namespace?: string }) => {
      const namespace = typeof arg === "string" ? arg : arg?.namespace;
      return createTranslator({
        locale: "en",
        messages: en,
        namespace: namespace as never,
      });
    },
    getLocale: async () => "en",
  };
});

const { db } = await import("@/server/db");
const { placeOrder } = await import("./order");
const { STORE_SETTINGS_ID } = await import("@/server/settings");

let productId: string;
let variantId: string;
let deliveryZoneId: string;
let hadSettingsRow = false;
let originalPickupEnabled = true;
const createdOrderIds: string[] = [];

const contact = { fullName: "Pickup Shopper", phone: "+970595000000" };

beforeAll(async () => {
  const stamp = Date.now();
  const product = await db.product.create({
    data: {
      title: "Test Product (order.pickup.test.ts)",
      slug: `test-product-pickup-${stamp}`,
      basePriceCents: 3000,
      status: "active",
      variants: {
        create: [{ sku: `TEST-PICKUP-${stamp}`, size: "M", color: "Black", inventoryQuantity: 5 }],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;

  const zone = await db.deliveryZone.create({
    data: { name: "TEST_ZONE_PICKUP", feeCents: 1500, position: 0 },
  });
  deliveryZoneId = zone.id;

  const settings = await db.storeSettings.findUnique({ where: { id: STORE_SETTINGS_ID } });
  hadSettingsRow = Boolean(settings);
  originalPickupEnabled = settings?.pickupEnabled ?? true;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {});
  await db.order.deleteMany({ where: { deliveryZoneId } }).catch(() => {});
  await db.deliveryZone.delete({ where: { id: deliveryZoneId } }).catch(() => {});
  const staleCarts = await db.cart.findMany({
    where: { guestToken: { startsWith: "test-pickup-token-" } },
    select: { id: true },
  });
  await db.cartItem.deleteMany({ where: { cartId: { in: staleCarts.map((c) => c.id) } } }).catch(() => {});
  await db.cart.deleteMany({ where: { guestToken: { startsWith: "test-pickup-token-" } } }).catch(() => {});
  await db.product.delete({ where: { id: productId } }).catch(() => {});
  if (hadSettingsRow) {
    await db.storeSettings.update({
      where: { id: STORE_SETTINGS_ID },
      data: { pickupEnabled: originalPickupEnabled },
    });
  } else {
    await db.storeSettings.delete({ where: { id: STORE_SETTINGS_ID } }).catch(() => {});
  }
  await db.$disconnect();
});

afterEach(() => {
  mockGetCurrentUser.mockReset();
  mockRedirect.mockReset();
  cookieJar.clear();
});

async function createGuestCartWithItem(): Promise<void> {
  const token = `test-pickup-token-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const cart = await db.cart.create({ data: { guestToken: token } });
  await db.cartItem.create({ data: { cartId: cart.id, productId, variantId, quantity: 1 } });
  cookieJar.set("cart_token", token);
}

async function setPickupEnabled(enabled: boolean): Promise<void> {
  await db.storeSettings.upsert({
    where: { id: STORE_SETTINGS_ID },
    create: { id: STORE_SETTINGS_ID, pickupEnabled: enabled },
    update: { pickupEnabled: enabled },
  });
}

describe("placeOrder — pickup in the shop", () => {
  it("creates a pickup order with no address, no zone and no delivery fee", async () => {
    await setPickupEnabled(true);
    mockGetCurrentUser.mockResolvedValue(null);
    await createGuestCartWithItem();
    const stockBefore = (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
      .inventoryQuantity;

    await placeOrder({
      fulfillment: "pickup",
      pickupContact: contact,
      items: [{ variantId, quantity: 1 }],
      guestEmail: "pickup-guest@example.com",
    });

    expect(mockRedirect).toHaveBeenCalledTimes(1);
    const orderId = String(mockRedirect.mock.calls[0][0]).split("/").pop()!;
    createdOrderIds.push(orderId);

    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.fulfillment).toBe("pickup");
    expect(order.shippingName).toBe(contact.fullName);
    expect(order.shippingPhone).toBe(contact.phone);
    expect(order.shippingLine1).toBe("");
    expect(order.deliveryZoneId).toBeNull();
    expect(order.deliveryFeeCents).toBe(0);
    expect(order.subtotalCents).toBe(3000);

    const stockAfter = (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
      .inventoryQuantity;
    expect(stockAfter).toBe(stockBefore - 1);
  });

  it("ignores a delivery zone sent with a pickup order", async () => {
    await setPickupEnabled(true);
    mockGetCurrentUser.mockResolvedValue(null);
    await createGuestCartWithItem();

    await placeOrder({
      fulfillment: "pickup",
      pickupContact: contact,
      deliveryZoneId,
      items: [{ variantId, quantity: 1 }],
      guestEmail: "pickup-guest@example.com",
    });

    const orderId = String(mockRedirect.mock.calls[0][0]).split("/").pop()!;
    createdOrderIds.push(orderId);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.deliveryZoneId).toBeNull();
    expect(order.deliveryFeeCents).toBe(0);
  });

  it("refuses pickup when the store has switched it off", async () => {
    await setPickupEnabled(false);
    mockGetCurrentUser.mockResolvedValue(null);
    await createGuestCartWithItem();

    const result = await placeOrder({
      fulfillment: "pickup",
      pickupContact: contact,
      items: [{ variantId, quantity: 1 }],
      guestEmail: "pickup-guest@example.com",
    });

    expect(result).toEqual({ success: false, error: expect.stringMatching(/pickup/i) });
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("refuses pickup without a name and phone", async () => {
    await setPickupEnabled(true);
    mockGetCurrentUser.mockResolvedValue(null);
    await createGuestCartWithItem();

    const result = await placeOrder({
      fulfillment: "pickup",
      items: [{ variantId, quantity: 1 }],
      guestEmail: "pickup-guest@example.com",
    });

    expect(result.success).toBe(false);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("still requires an address and zone for delivery", async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    await createGuestCartWithItem();

    const result = await placeOrder({
      fulfillment: "delivery",
      items: [{ variantId, quantity: 1 }],
      guestEmail: "pickup-guest@example.com",
    });

    expect(result.success).toBe(false);
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
