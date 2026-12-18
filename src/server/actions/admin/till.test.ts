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

// Pretend "today" is a day in 2001, so these tests never meet a real shop
// day's sales or till in the local database.
const TODAY = "2001-03-04";
vi.mock("@/lib/businessDay", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/businessDay")>()),
  businessDateOf: () => TODAY,
}));

const { db } = await import("@/server/db");
const { openTill, closeTill } = await import("./till");
const { getDayReport } = await import("@/server/dayReport");
const { businessDayRange } = await import("@/lib/businessDay");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
const OTHER_DAY = "2001-03-05";
let adminUser: { id: string; supabaseId: string; name: string | null };
let staffUser: { id: string; supabaseId: string; name: string | null };
let customerUser: { id: string; supabaseId: string };

/** An order during TODAY (12:00 shop time), straight in the database. */
async function order(data: {
  channel: "in_store" | "online";
  subtotalCents: number;
  discountCents?: number;
  paymentMethod?: "cash" | "card";
  soldByUserId?: string;
  status?: "delivered" | "cancelled" | "pending";
  deliveryFeeCents?: number;
}) {
  const { start } = businessDayRange(TODAY);
  return db.order.create({
    data: {
      channel: data.channel,
      status: data.status ?? "delivered",
      subtotalCents: data.subtotalCents,
      discountCents: data.discountCents ?? 0,
      paymentMethod: data.paymentMethod ?? null,
      soldByUserId: data.soldByUserId ?? null,
      userId: data.channel === "online" ? customerUser.id : null,
      deliveryFeeCents: data.deliveryFeeCents ?? null,
      shippingName: "",
      shippingLine1: "",
      shippingCity: "",
      createdAt: new Date(start.getTime() + 12 * 3600000),
      items: {
        create: [{ titleSnapshot: "Test Product (till.test.ts)", size: "M", color: "Blue", priceCents: data.subtotalCents, quantity: 1 }],
      },
    },
    include: { items: true },
  });
}

beforeAll(async () => {
  adminUser = await db.user.create({
    data: { supabaseId: `test-admin-till-${stamp}`, email: `admin-till-test-${stamp}@example.com`, role: "admin", name: "Owner" },
  });
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-till-${stamp}`, email: `staff-till-test-${stamp}@example.com`, role: "staff", name: "Sami" },
  });
  customerUser = await db.user.create({
    data: { supabaseId: `test-customer-till-${stamp}`, email: `customer-till-test-${stamp}@example.com`, role: "customer" },
  });
  await db.tillDay.deleteMany({ where: { businessDate: { in: [TODAY, OTHER_DAY] } } });

  // TODAY: cash 100.00 −10.00 discount by Sami, card 50.00 by Owner,
  // a cash refund of 30.00 by Sami, online 80.00 + 15.00 delivery, and a
  // cancelled online order that doesn't count.
  await order({ channel: "in_store", subtotalCents: 10000, discountCents: 1000, paymentMethod: "cash", soldByUserId: staffUser.id });
  await order({ channel: "in_store", subtotalCents: 5000, paymentMethod: "card", soldByUserId: adminUser.id });
  const refunded = await order({ channel: "in_store", subtotalCents: 3000, paymentMethod: "cash", soldByUserId: staffUser.id });
  await db.return.create({
    data: {
      orderId: refunded.id,
      processedByUserId: staffUser.id,
      refundMethod: "cash",
      refundCents: 3000,
      createdAt: refunded.createdAt,
      items: { create: [{ orderItemId: refunded.items[0]!.id, quantity: 1, refundCents: 3000, restocked: true }] },
    },
  });
  await order({ channel: "online", subtotalCents: 8000, deliveryFeeCents: 1500, status: "pending" });
  await order({ channel: "online", subtotalCents: 99900, status: "cancelled" });
});

afterAll(async () => {
  await db.order.deleteMany({ where: { items: { some: { titleSnapshot: "Test Product (till.test.ts)" } } } });
  await db.tillDay.deleteMany({ where: { businessDate: { in: [TODAY, OTHER_DAY] } } });
  await db.auditLog.deleteMany({ where: { actorUserId: { in: [adminUser.id, staffUser.id] } } });
  for (const user of [adminUser, staffUser, customerUser]) {
    await db.user.delete({ where: { id: user.id } }).catch(() => {});
  }
  await db.$disconnect();
});

describe("getDayReport", () => {
  it("adds up the day's counter sales, refunds, staff and online orders", async () => {
    const report = await getDayReport(TODAY);
    expect(report.inStore).toEqual({
      count: 3,
      subtotalCents: 18000,
      discountCents: 1000,
      totalCents: 17000,
      cash: { count: 2, cents: 12000 },
      card: { count: 1, cents: 5000 },
    });
    expect(report.returns).toMatchObject({ count: 1, units: 1, refundCents: 3000, cash: { count: 1, cents: 3000 } });
    expect(report.netCents).toBe(14000);
    expect(report.cashNetCents).toBe(9000);
    expect(report.online).toEqual({ count: 1, totalCents: 9500 });
    expect(report.byStaff).toEqual([
      { userId: staffUser.id, name: "Sami", salesCount: 2, salesCents: 12000, returnsCount: 1, refundCents: 3000 },
      { userId: adminUser.id, name: "Owner", salesCount: 1, salesCents: 5000, returnsCount: 0, refundCents: 0 },
    ]);
    expect((await getDayReport(OTHER_DAY)).inStore.count).toBe(0);
  });
});

describe("till", () => {
  it("is staff-only", async () => {
    actAs(customerUser);
    await expect(openTill({ date: TODAY, openingCashCents: 0 })).rejects.toMatchObject({ url: "/" });
  });

  it("lets staff open and close today's till once, against the expected cash", async () => {
    actAs(staffUser);
    expect(await openTill({ date: OTHER_DAY, openingCashCents: 20000 })).toEqual({ success: false, code: "notToday" });
    expect(await closeTill({ date: TODAY, countedCashCents: 0 })).toEqual({ success: false, code: "notOpen" });

    expect(await openTill({ date: TODAY, openingCashCents: 20000 })).toEqual({ success: true });
    // Expected: 200.00 opening + 120.00 cash sales − 30.00 cash refund = 290.00.
    expect(await closeTill({ date: TODAY, countedCashCents: 28500, note: "Short 5" })).toEqual({ success: true });
    const till = await db.tillDay.findUniqueOrThrow({ where: { businessDate: TODAY } });
    expect(till).toMatchObject({
      openingCashCents: 20000,
      openedByUserId: staffUser.id,
      countedCashCents: 28500,
      expectedCashCents: 29000,
      closedByUserId: staffUser.id,
      note: "Short 5",
    });

    expect(await closeTill({ date: TODAY, countedCashCents: 29000 })).toEqual({ success: false, code: "alreadyClosed" });
    expect(await openTill({ date: TODAY, openingCashCents: 0 })).toEqual({ success: false, code: "alreadyClosed" });
  });

  it("lets an admin handle any day and re-close a till to correct the count", async () => {
    actAs(adminUser);
    expect(await openTill({ date: OTHER_DAY, openingCashCents: 5000 })).toEqual({ success: true });
    expect(await closeTill({ date: OTHER_DAY, countedCashCents: 5000 })).toEqual({ success: true });
    expect(await closeTill({ date: TODAY, countedCashCents: 29000 })).toEqual({ success: true });
    const till = await db.tillDay.findUniqueOrThrow({ where: { businessDate: TODAY } });
    expect(till).toMatchObject({ countedCashCents: 29000, closedByUserId: adminUser.id });
    expect(await openTill({ date: "2001-02-30", openingCashCents: 0 })).toEqual({ success: false, code: "invalid" });
  });
});
