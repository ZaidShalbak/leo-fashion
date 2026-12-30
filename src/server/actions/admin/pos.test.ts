// @vitest-environment node
//
// Integration tests against the real local dev database, same setup as
// orders.test.ts/barcodes.test.ts: real requireAdmin, with only
// next/headers and @supabase/ssr mocked to pick the signed-in user.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {} }),
}));

const authState = vi.hoisted(() => ({ supabaseId: null as string | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: authState.supabaseId ? { id: authState.supabaseId } : null },
        error: null,
      }),
    },
  }),
}));

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// The staff discount limit is a shared StoreSettings row that staff.test.ts
// changes while test files run in parallel, so pin it here: staff 15%,
// admins unlimited (the same rule getPosMaxDiscountPercent applies).
vi.mock("@/server/settings", () => ({
  getPosMaxDiscountPercent: async (user: { role: string }) => (user.role === "admin" ? 100 : 15),
}));

const { db } = await import("@/server/db");
const { createInStoreSale } = await import("./pos");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
let adminUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string };
let staffUser: { id: string; supabaseId: string };
let brandId: string;
let jeansId: string;
let teeId: string;
let jeans32: string; // 5 in stock, 219.00
let jeans34: string; // 1 in stock, override 239.00
let teeM: string; // 10 in stock, brand on 10% sale → 62.10

async function stock(variantId: string) {
  return (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).inventoryQuantity;
}

beforeAll(async () => {
  adminUser = await db.user.create({
    data: { supabaseId: `test-admin-pos-${stamp}`, email: `admin-pos-test-${stamp}@example.com`, role: "admin" },
  });
  customerUser = await db.user.create({
    data: {
      supabaseId: `test-customer-pos-${stamp}`,
      email: `customer-pos-test-${stamp}@example.com`,
      role: "customer",
    },
  });

  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-pos-${stamp}`, email: `staff-pos-test-${stamp}@example.com`, role: "staff" },
  });

  const brand = await db.brand.create({ data: { name: `TEST Brand pos ${stamp}`, slug: `test-brand-pos-${stamp}` } });
  brandId = brand.id;
  await db.sale.create({
    data: { title: `TEST Sale pos ${stamp}`, scope: "BRAND", brandId, percentOff: 10, isActive: true },
  });

  const jeans = await db.product.create({
    data: {
      title: "Test Product (admin/pos.test.ts) Jeans",
      slug: `test-product-pos-jeans-${stamp}`,
      basePriceCents: 21900,
      // Archived online: the counter can still sell it (see createInStoreSale).
      status: "archived",
      variants: {
        create: [
          { sku: `TEST-POS-J32-${stamp}`, size: "32", color: "Blue", inventoryQuantity: 5, costCents: 9000 },
          { sku: `TEST-POS-J34-${stamp}`, size: "34", color: "Blue", inventoryQuantity: 1, priceOverrideCents: 23900 },
        ],
      },
    },
    include: { variants: true },
  });
  jeansId = jeans.id;
  jeans32 = jeans.variants.find((v) => v.size === "32")!.id;
  jeans34 = jeans.variants.find((v) => v.size === "34")!.id;

  const tee = await db.product.create({
    data: {
      title: "Test Product (admin/pos.test.ts) Tee",
      slug: `test-product-pos-tee-${stamp}`,
      basePriceCents: 6900,
      status: "active",
      brandId,
      variants: { create: [{ sku: `TEST-POS-TM-${stamp}`, size: "M", color: "White", inventoryQuantity: 10 }] },
    },
    include: { variants: true },
  });
  teeId = tee.id;
  teeM = tee.variants[0]!.id;
});

afterAll(async () => {
  await db.order.deleteMany({
    where: { channel: "in_store", items: { some: { productId: { in: [jeansId, teeId] } } } },
  });
  await db.auditLog.deleteMany({ where: { actorUserId: { in: [adminUser.id, staffUser.id] } } });
  await db.product.deleteMany({ where: { id: { in: [jeansId, teeId] } } }).catch(() => {});
  await db.brand.delete({ where: { id: brandId } }).catch(() => {}); // cascades the TEST sale
  await db.user.delete({ where: { id: adminUser.id } }).catch(() => {});
  await db.user.delete({ where: { id: customerUser.id } }).catch(() => {});
  await db.user.delete({ where: { id: staffUser.id } }).catch(() => {});
  await db.$disconnect();
});

describe("requireStaff gating", () => {
  it("redirects signed-out callers and customers without touching stock", async () => {
    actAs(null);
    await expect(
      createInStoreSale({ lines: [{ variantId: jeans32, quantity: 1 }], paymentMethod: "cash" })
    ).rejects.toMatchObject({ url: "/login" });
    actAs(customerUser);
    await expect(
      createInStoreSale({ lines: [{ variantId: jeans32, quantity: 1 }], paymentMethod: "cash" })
    ).rejects.toMatchObject({ url: "/" });
    expect(await stock(jeans32)).toBe(5);
  });
});

describe("createInStoreSale", () => {
  it("records a cash sale from database prices, applies sales and the discount, and takes stock", async () => {
    actAs(adminUser);
    const result = await createInStoreSale({
      lines: [
        { variantId: jeans32, quantity: 1 },
        { variantId: teeM, quantity: 1 },
        { variantId: teeM, quantity: 1 }, // scanned twice → merged
      ],
      discountPercent: 10,
      paymentMethod: "cash",
      cashReceivedCents: 40000,
      customerName: "Lina",
      customerPhone: "0599000000",
      locale: "ar",
    });

    // 219.00 + 2 × 62.10 (tee 69.00 −10% brand sale) = 343.20; −10% (34.32) = 308.88
    expect(result).toEqual({
      success: true,
      orderId: expect.any(String),
      receiptNumber: expect.any(Number),
      totalCents: 30888,
      changeCents: 9112,
      creditOwedCents: null,
    });
    if (!result.success) return;

    const order = await db.order.findUniqueOrThrow({ where: { id: result.orderId }, include: { items: true } });
    expect(order).toMatchObject({
      channel: "in_store",
      status: "delivered",
      userId: null,
      paymentMethod: "cash",
      cashReceivedCents: 40000,
      subtotalCents: 34320,
      discountCents: 3432,
      discountPercentSnapshot: 10,
      shippingName: "Lina",
      shippingPhone: "0599000000",
      deliveryFeeCents: null,
      localeSnapshot: "ar",
      soldByUserId: adminUser.id,
    });
    expect(order.viewedByAdminAt).not.toBeNull();
    const tee = order.items.find((i) => i.variantId === teeM)!;
    expect(tee).toMatchObject({ quantity: 2, priceCents: 6210, compareAtPriceCentsSnapshot: 6900 });
    const jeans = order.items.find((i) => i.variantId === jeans32)!;
    expect(jeans).toMatchObject({ quantity: 1, priceCents: 21900, costCentsSnapshot: 9000 });

    expect(await stock(jeans32)).toBe(4);
    expect(await stock(teeM)).toBe(8);

    const audit = await db.auditLog.findFirst({
      where: { actorUserId: adminUser.id, action: "order.in_store_sale", targetId: result.orderId },
    });
    expect(audit).not.toBeNull();
  });

  it("records a card sale with no cash amount and no customer details", async () => {
    actAs(adminUser);
    const result = await createInStoreSale({
      lines: [{ variantId: jeans32, quantity: 1 }],
      paymentMethod: "card",
      cashReceivedCents: 50000, // ignored for card
    });
    expect(result).toMatchObject({ success: true, totalCents: 21900, changeCents: null });
    if (!result.success) return;
    const order = await db.order.findUniqueOrThrow({ where: { id: result.orderId } });
    expect(order).toMatchObject({ paymentMethod: "card", cashReceivedCents: null, shippingName: "", shippingPhone: null });
  });

  it("refuses more than is in stock, reports what's left, and changes nothing", async () => {
    actAs(adminUser);
    const before = await stock(jeans32);
    const result = await createInStoreSale({
      lines: [
        { variantId: jeans32, quantity: 1 },
        { variantId: jeans34, quantity: 2 },
      ],
      paymentMethod: "card",
    });
    expect(result).toEqual({
      success: false,
      code: "outOfStock",
      item: { title: "Test Product (admin/pos.test.ts) Jeans", size: "34", color: "Blue", available: 1 },
    });
    // Rolled back: the first line's decrement didn't stick either.
    expect(await stock(jeans32)).toBe(before);
    expect(await stock(jeans34)).toBe(1);
  });

  it("refuses cash that doesn't cover the total, rolling back stock", async () => {
    actAs(adminUser);
    const before = await stock(jeans32);
    const result = await createInStoreSale({
      lines: [{ variantId: jeans32, quantity: 1 }],
      paymentMethod: "cash",
      cashReceivedCents: 10000,
    });
    expect(result).toEqual({ success: false, code: "cashTooLow" });
    expect(await stock(jeans32)).toBe(before);
  });

  it("rejects an unknown variant and malformed input", async () => {
    actAs(adminUser);
    expect(
      await createInStoreSale({ lines: [{ variantId: "ckdoesnotexist00000000000", quantity: 1 }], paymentMethod: "card" })
    ).toEqual({ success: false, code: "notFound" });
    expect(await createInStoreSale({ lines: [], paymentMethod: "card" })).toEqual({ success: false, code: "invalid" });
  });

  it("sells the last unit exactly once when two sales race for it", async () => {
    actAs(adminUser);
    expect(await stock(jeans34)).toBe(1);
    const [a, b] = await Promise.all([
      createInStoreSale({ lines: [{ variantId: jeans34, quantity: 1 }], paymentMethod: "card" }),
      createInStoreSale({ lines: [{ variantId: jeans34, quantity: 1 }], paymentMethod: "card" }),
    ]);
    expect([a.success, b.success].filter(Boolean)).toHaveLength(1);
    expect(await stock(jeans34)).toBe(0);
  });
});

describe("staff sales and the discount limit", () => {
  it("lets staff sell, recording who rang it up, within the discount limit", async () => {
    actAs(staffUser);
    const result = await createInStoreSale({
      lines: [{ variantId: teeM, quantity: 1 }],
      discountPercent: 15,
      paymentMethod: "card",
    });
    expect(result).toMatchObject({ success: true, totalCents: 5278 }); // 62.10 − 15% (9.315 → 9.32)
    if (!result.success) return;
    const order = await db.order.findUniqueOrThrow({ where: { id: result.orderId } });
    expect(order).toMatchObject({ soldByUserId: staffUser.id, discountPercentSnapshot: 15, discountCents: 932 });
    const audit = await db.auditLog.findFirst({
      where: { actorUserId: staffUser.id, action: "order.in_store_sale", targetId: result.orderId },
    });
    expect(audit?.metadata).toMatchObject({ discountPercent: 15, discountCents: 932 });
  });

  it("refuses a staff discount over the limit without touching stock", async () => {
    actAs(staffUser);
    const before = await stock(teeM);
    expect(
      await createInStoreSale({ lines: [{ variantId: teeM, quantity: 1 }], discountPercent: 16, paymentMethod: "card" })
    ).toEqual({ success: false, code: "discountTooHigh", maxDiscountPercent: 15 });
    expect(await stock(teeM)).toBe(before);
  });

  it("takes an amount discount off, recording no percentage, within the limit", async () => {
    actAs(staffUser);
    // 62.10 → 52.80 is 9.30 off (15% would be 9.32, so this is allowed).
    const result = await createInStoreSale({
      lines: [{ variantId: teeM, quantity: 1 }],
      discountAmountCents: 930,
      paymentMethod: "card",
    });
    expect(result).toMatchObject({ success: true, totalCents: 5280 });
    if (!result.success) return;
    const order = await db.order.findUniqueOrThrow({ where: { id: result.orderId } });
    expect(order).toMatchObject({ discountCents: 930, discountPercentSnapshot: null });
    const audit = await db.auditLog.findFirst({
      where: { actorUserId: staffUser.id, action: "order.in_store_sale", targetId: result.orderId },
    });
    expect(audit?.metadata).toMatchObject({ discountAmountCents: 930, discountCents: 930, discountPercent: null });
  });

  it("refuses an amount discount over the staff limit without touching stock", async () => {
    actAs(staffUser);
    const before = await stock(teeM);
    // The limit is 15% of 62.10 = 9.32.
    expect(
      await createInStoreSale({ lines: [{ variantId: teeM, quantity: 1 }], discountAmountCents: 933, paymentMethod: "card" })
    ).toEqual({ success: false, code: "discountTooHigh", maxDiscountPercent: 15 });
    expect(await stock(teeM)).toBe(before);
  });

  it("doesn't limit admins", async () => {
    actAs(adminUser);
    const result = await createInStoreSale({
      lines: [{ variantId: teeM, quantity: 1 }],
      discountPercent: 50,
      paymentMethod: "card",
    });
    expect(result).toMatchObject({ success: true, totalCents: 3105 });
  });
});
