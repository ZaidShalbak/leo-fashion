// @vitest-environment node
//
// Credit sales (دين), against the real local dev database, same setup as
// pos.test.ts: real requireStaff, with next/headers and @supabase/ssr mocked
// to pick the signed-in user.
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

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// Shared StoreSettings rows that other test files change: pinned here.
vi.mock("@/server/settings", () => ({
  getPosMaxDiscountPercent: async () => 100,
  getReturnWindowDays: async () => null,
}));

const { db } = await import("@/server/db");
const { createInStoreSale } = await import("./pos");
const { recordCreditPayment } = await import("./credit");
const { createReturn } = await import("./returns");
const { getCreditStatus } = await import("@/server/credit");
const { getShiftFigures } = await import("@/server/shifts");

const stamp = Date.now();
let staffUser: { id: string; supabaseId: string };
let productId: string;
let jeans: string; // ₪280, 20 in stock
let tee: string; // ₪100, 20 in stock

const customer = { customerName: "Test Credit Customer", customerPhone: "0599 123 456" };

async function sale(lines: { variantId: string; quantity: number }[], extra: Record<string, unknown> = {}) {
  const result = await createInStoreSale({ lines, paymentMethod: "credit", ...customer, ...extra });
  if (!result.success) throw new Error(`sale failed: ${result.code}`);
  return result;
}

beforeAll(async () => {
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-credit-${stamp}`, email: `staff-credit-${stamp}@example.com`, role: "staff" },
  });
  const product = await db.product.create({
    data: {
      title: "Test Product (admin/credit.test.ts)",
      slug: `test-product-credit-${stamp}`,
      basePriceCents: 28000,
      status: "active",
      variants: {
        create: [
          { sku: `TEST-CREDIT-J-${stamp}`, size: "32", color: "Blue", inventoryQuantity: 20 },
          { sku: `TEST-CREDIT-T-${stamp}`, size: "M", color: "Black", inventoryQuantity: 20, priceOverrideCents: 10000 },
        ],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  jeans = product.variants.find((v) => v.size === "32")!.id;
  tee = product.variants.find((v) => v.size === "M")!.id;
  authState.supabaseId = staffUser.supabaseId;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { items: { some: { productId } } } });
  await db.auditLog.deleteMany({ where: { actorUserId: staffUser.id } });
  await db.product.delete({ where: { id: productId } }).catch(() => {});
  await db.user.delete({ where: { id: staffUser.id } }).catch(() => {});
  await db.$disconnect();
});

describe("credit sales at the counter", () => {
  it("needs the customer's name and phone", async () => {
    const result = await createInStoreSale({ lines: [{ variantId: tee, quantity: 1 }], paymentMethod: "credit" });
    expect(result).toEqual({ success: false, code: "creditNeedsCustomer" });
  });

  it("refuses a credit sale paid in full, without touching stock", async () => {
    const before = (await db.productVariant.findUniqueOrThrow({ where: { id: tee } })).inventoryQuantity;
    const result = await createInStoreSale({
      lines: [{ variantId: tee, quantity: 1 }],
      paymentMethod: "credit",
      creditPaidCents: 10000,
      creditPaidMethod: "cash",
      ...customer,
    });
    expect(result).toEqual({ success: false, code: "creditPaidTooMuch" });
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: tee } })).inventoryQuantity).toBe(before);
  });

  it("records what was paid now and what's owed, with a discount", async () => {
    const result = await sale([{ variantId: jeans, quantity: 1 }], {
      discountAmountCents: 10000,
      creditPaidCents: 5000,
      creditPaidMethod: "card",
    });
    expect(result.totalCents).toBe(18000);
    expect(result.creditOwedCents).toBe(13000);

    const order = await db.order.findUniqueOrThrow({
      where: { id: result.orderId },
      include: { creditPayments: true },
    });
    expect(order.paymentMethod).toBe("credit");
    expect(order.shippingName).toBe(customer.customerName);
    expect(order.creditPayments).toMatchObject([{ amountCents: 5000, method: "card", receivedByUserId: staffUser.id }]);
    expect(await getCreditStatus(order.id)).toEqual({ paidCents: 5000, balanceCents: 13000 });
  });
});

describe("recordCreditPayment", () => {
  it("takes payments in parts and refuses more than is owed", async () => {
    const { orderId } = await sale([{ variantId: jeans, quantity: 1 }]);

    expect(await recordCreditPayment({ orderId, amountCents: 10000, method: "cash" })).toEqual({
      success: true,
      balanceCents: 18000,
    });
    expect(await recordCreditPayment({ orderId, amountCents: 18001, method: "cash" })).toEqual({
      success: false,
      code: "tooMuch",
      balanceCents: 18000,
    });
    expect(await recordCreditPayment({ orderId, amountCents: 18000, method: "card" })).toEqual({
      success: true,
      balanceCents: 0,
    });
    expect(await getCreditStatus(orderId)).toEqual({ paidCents: 28000, balanceCents: 0 });
  });

  it("refuses a sale that wasn't on credit", async () => {
    const paid = await createInStoreSale({ lines: [{ variantId: tee, quantity: 1 }], paymentMethod: "cash" });
    if (!paid.success) throw new Error("sale failed");
    expect(await recordCreditPayment({ orderId: paid.orderId, amountCents: 100, method: "cash" })).toEqual({
      success: false,
      code: "notCredit",
    });
  });

  it("lets only one of two payments for the last amount through", async () => {
    const { orderId } = await sale([{ variantId: tee, quantity: 1 }]);
    const results = await Promise.all([
      recordCreditPayment({ orderId, amountCents: 10000, method: "cash" }),
      recordCreditPayment({ orderId, amountCents: 10000, method: "cash" }),
    ]);
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(await getCreditStatus(orderId)).toEqual({ paidCents: 10000, balanceCents: 0 });
  });
});

describe("returns on a credit sale", () => {
  it("come off what's owed first, and hand back only the rest", async () => {
    // ₪380 on credit, ₪100 paid now.
    const { orderId } = await sale(
      [
        { variantId: jeans, quantity: 1 },
        { variantId: tee, quantity: 1 },
      ],
      { creditPaidCents: 10000, creditPaidMethod: "cash" }
    );
    const items = await db.orderItem.findMany({ where: { orderId } });
    const jeansLine = items.find((i) => i.variantId === jeans)!;
    const teeLine = items.find((i) => i.variantId === tee)!;

    // Jeans (₪280) back: exactly what's still owed, nothing handed back.
    const first = await createReturn({
      orderId,
      lines: [{ orderItemId: jeansLine.id, quantity: 1, restock: true }],
      refundMethod: "cash",
    });
    expect(first).toMatchObject({ success: true, refundCents: 28000, debtReducedCents: 28000, paidOutCents: 0 });
    expect(await getCreditStatus(orderId)).toEqual({ paidCents: 10000, balanceCents: 0 });

    // Then the tee (₪100): nothing owed any more, so it's handed back.
    const second = await createReturn({
      orderId,
      lines: [{ orderItemId: teeLine.id, quantity: 1, restock: true }],
      refundMethod: "cash",
    });
    expect(second).toMatchObject({ success: true, refundCents: 10000, debtReducedCents: 0, paidOutCents: 10000 });
  });
});

describe("shift figures", () => {
  it("count a credit sale as credit, and only its payments as money in", async () => {
    const start = new Date(Date.now() - 1000);
    const { orderId } = await sale([{ variantId: tee, quantity: 1 }], {
      creditPaidCents: 4000,
      creditPaidMethod: "cash",
    });
    await recordCreditPayment({ orderId, amountCents: 1500, method: "card" });
    const figures = await getShiftFigures(start, new Date(Date.now() + 1000));

    // Other test files sell at the same time, so only lower bounds are safe.
    expect(figures.sales.credit.cents).toBeGreaterThanOrEqual(10000);
    expect(figures.creditPayments.cash.cents).toBeGreaterThanOrEqual(4000);
    expect(figures.creditPayments.card.cents).toBeGreaterThanOrEqual(1500);
  });
});
