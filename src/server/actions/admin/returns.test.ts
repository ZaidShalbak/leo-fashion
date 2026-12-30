// @vitest-environment node
//
// Integration tests against the real local dev database, same setup as
// pos.test.ts: real requireAdmin, with only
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

// Settings are a shared row other test files change in parallel, so pin
// them: staff get a 14-day return window, admins none (the same rule
// getReturnWindowDays applies).
vi.mock("@/server/settings", () => ({
  getPosMaxDiscountPercent: async (user: { role: string }) => (user.role === "admin" ? 100 : 20),
  getReturnWindowDays: async (user: { role: string }) => (user.role === "admin" ? null : 14),
}));

const { db } = await import("@/server/db");
const { createInStoreSale } = await import("./pos");
const { createReturn, findSaleForReturn } = await import("./returns");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
let adminUser: { id: string; supabaseId: string };
let staffUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string };
let productId: string;
let shirtM: string; // 100.00
let shirtL: string; // 50.00

async function stock(variantId: string) {
  return (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).inventoryQuantity;
}

/** A counter sale: 2 × M (100.00) + 1 × L (50.00) = 250.00, −10% = 225.00. */
async function sale() {
  actAs(adminUser);
  const result = await createInStoreSale({
    lines: [
      { variantId: shirtM, quantity: 2 },
      { variantId: shirtL, quantity: 1 },
    ],
    discountPercent: 10,
    paymentMethod: "card",
  });
  if (!result.success) throw new Error(`sale failed: ${result.code}`);
  const order = await db.order.findUniqueOrThrow({ where: { id: result.orderId }, include: { items: true } });
  const m = order.items.find((i) => i.variantId === shirtM)!;
  const l = order.items.find((i) => i.variantId === shirtL)!;
  return { order, receiptNumber: result.receiptNumber, m, l };
}

beforeAll(async () => {
  adminUser = await db.user.create({
    data: { supabaseId: `test-admin-ret-${stamp}`, email: `admin-ret-test-${stamp}@example.com`, role: "admin" },
  });
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-ret-${stamp}`, email: `staff-ret-test-${stamp}@example.com`, role: "staff" },
  });
  customerUser = await db.user.create({
    data: {
      supabaseId: `test-customer-ret-${stamp}`,
      email: `customer-ret-test-${stamp}@example.com`,
      role: "customer",
    },
  });
  const product = await db.product.create({
    data: {
      title: "Test Product (admin/returns.test.ts) Shirt",
      slug: `test-product-ret-shirt-${stamp}`,
      basePriceCents: 10000,
      status: "active",
      variants: {
        create: [
          { sku: `TEST-RET-M-${stamp}`, size: "M", color: "Blue", inventoryQuantity: 50 },
          { sku: `TEST-RET-L-${stamp}`, size: "L", color: "Blue", inventoryQuantity: 50, priceOverrideCents: 5000 },
        ],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  shirtM = product.variants.find((v) => v.size === "M")!.id;
  shirtL = product.variants.find((v) => v.size === "L")!.id;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { items: { some: { productId } } } });
  await db.auditLog.deleteMany({ where: { actorUserId: { in: [adminUser.id, staffUser.id] } } });
  await db.product.delete({ where: { id: productId } }).catch(() => {});
  for (const user of [adminUser, staffUser, customerUser]) {
    await db.user.delete({ where: { id: user.id } }).catch(() => {});
  }
  await db.$disconnect();
});

describe("gating", () => {
  it("is staff-only", async () => {
    actAs(customerUser);
    await expect(findSaleForReturn("1001")).rejects.toMatchObject({ url: "/" });
    await expect(
      createReturn({ orderId: "ckxxxxxxxxxxxxxxxxxxxxxxx", lines: [], refundMethod: "cash" })
    ).rejects.toMatchObject({ url: "/" });
  });
});

describe("findSaleForReturn", () => {
  it("finds a counter sale by its receipt number (Arabic digits too) and its order number", async () => {
    const { order, receiptNumber } = await sale();
    actAs(staffUser);

    const arabic = String(receiptNumber).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
    for (const code of [String(receiptNumber), arabic, order.id.slice(-8).toUpperCase()]) {
      const found = await findSaleForReturn(code);
      expect(found.success, code).toBe(true);
      if (!found.success) continue;
      expect(found.sale).toMatchObject({
        orderId: order.id,
        label: String(receiptNumber),
        windowDays: 14,
        withinWindow: true,
      });
      // 225.00 paid in total, split by line amount: 180.00 + 45.00.
      expect(found.sale.lines.map((l) => l.netCents).sort((a, b) => a - b)).toEqual([4500, 18000]);
    }
    expect(await findSaleForReturn("99999999")).toEqual({ success: false, code: "notFound" });
    expect(await findSaleForReturn("??")).toEqual({ success: false, code: "invalid" });
  });
});

describe("createReturn", () => {
  it("refunds what was paid, restocks, and records who did it", async () => {
    const { order, m, l } = await sale();
    const before = { m: await stock(shirtM), l: await stock(shirtL) };

    actAs(staffUser);
    const result = await createReturn({
      orderId: order.id,
      lines: [
        { orderItemId: m.id, quantity: 1, restock: true },
        { orderItemId: l.id, quantity: 1, restock: false }, // damaged
      ],
      refundMethod: "cash",
      note: "Wrong size",
    });
    // Half of M's 180.00 + all of L's 45.00.
    expect(result).toEqual({
      success: true,
      returnId: expect.any(String),
      refundCents: 13500,
      // Not a credit sale: everything is handed back.
      debtReducedCents: 0,
      paidOutCents: 13500,
    });
    if (!result.success) return;

    expect(await stock(shirtM)).toBe(before.m + 1);
    expect(await stock(shirtL)).toBe(before.l); // damaged: not restocked

    const saved = await db.return.findUniqueOrThrow({ where: { id: result.returnId }, include: { items: true } });
    expect(saved).toMatchObject({
      orderId: order.id,
      processedByUserId: staffUser.id,
      refundMethod: "cash",
      refundCents: 13500,
      note: "Wrong size",
    });
    expect(saved.items.find((i) => i.orderItemId === l.id)).toMatchObject({ restocked: false, refundCents: 4500 });

    // The original sale is untouched apart from the returned counts.
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    expect(after).toMatchObject({ status: "delivered", subtotalCents: 25000, discountCents: 2500 });
    expect(after.items.find((i) => i.id === m.id)!.returnedQuantity).toBe(1);

    const audit = await db.auditLog.findFirst({ where: { actorUserId: staffUser.id, action: "order.return", targetId: order.id } });
    expect(audit?.metadata).toMatchObject({ refundCents: 13500, units: 2, restockedUnits: 1 });
  });

  it("refuses returning more than was bought, across several returns", async () => {
    const { order, m } = await sale();
    actAs(staffUser);
    const first = await createReturn({
      orderId: order.id,
      lines: [{ orderItemId: m.id, quantity: 1, restock: true }],
      refundMethod: "card",
    });
    const second = await createReturn({
      orderId: order.id,
      lines: [{ orderItemId: m.id, quantity: 1, restock: true }],
      refundMethod: "card",
    });
    expect(first).toMatchObject({ success: true, refundCents: 9000 });
    expect(second).toMatchObject({ success: true, refundCents: 9000 });
    expect(
      await createReturn({ orderId: order.id, lines: [{ orderItemId: m.id, quantity: 1, restock: true }], refundMethod: "card" })
    ).toEqual({ success: false, code: "tooMany" });
  });

  it("lets only one of two racing returns take the last unit", async () => {
    const { order, l } = await sale();
    actAs(staffUser);
    const results = await Promise.all(
      [0, 1].map(() =>
        createReturn({ orderId: order.id, lines: [{ orderItemId: l.id, quantity: 1, restock: true }], refundMethod: "cash" })
      )
    );
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.filter((r) => !r.success)).toEqual([{ success: false, code: "tooMany" }]);
    expect(await db.return.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("holds staff to the return window but not admins", async () => {
    const { order, l } = await sale();
    await db.order.update({ where: { id: order.id }, data: { createdAt: new Date(Date.now() - 20 * 86400000) } });
    const input = {
      orderId: order.id,
      lines: [{ orderItemId: l.id, quantity: 1, restock: true }],
      refundMethod: "cash" as const,
    };

    actAs(staffUser);
    expect(await createReturn(input)).toEqual({ success: false, code: "windowExpired" });
    actAs(adminUser);
    expect(await createReturn(input)).toMatchObject({ success: true });
  });

  it("refuses online orders that haven't been delivered", async () => {
    const online = await db.order.create({
      data: {
        userId: customerUser.id,
        status: "shipped",
        shippingName: "Test",
        shippingLine1: "Street",
        shippingCity: "City",
        subtotalCents: 10000,
        items: {
          create: [{ productId, variantId: shirtM, titleSnapshot: "Shirt", size: "M", color: "Blue", priceCents: 10000, quantity: 1 }],
        },
      },
      include: { items: true },
    });
    actAs(staffUser);
    const input = {
      orderId: online.id,
      lines: [{ orderItemId: online.items[0]!.id, quantity: 1, restock: true }],
      refundMethod: "cash" as const,
    };
    expect(await createReturn(input)).toEqual({ success: false, code: "notDelivered" });

    await db.order.update({ where: { id: online.id }, data: { status: "delivered" } });
    expect(await createReturn(input)).toMatchObject({ success: true, refundCents: 10000 });
  });
});
