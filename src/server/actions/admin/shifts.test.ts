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

vi.mock("next-intl/server", () => ({ getLocale: async () => "en" }));

const { db } = await import("@/server/db");
const { deleteWithdrawal, endShift, recordWithdrawal, startShift } = await import("./shifts");
const { getShiftFigures } = await import("@/server/shifts");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
let staffA: { id: string; supabaseId: string };
let staffB: { id: string; supabaseId: string };
let admin: { id: string; supabaseId: string };
const shiftIds: string[] = [];
const orderIds: string[] = [];

beforeAll(async () => {
  // One drawer: nothing else may be open while these run.
  await db.tillShift.updateMany({ where: { closedAt: null }, data: { closedAt: new Date() } });
  [staffA, staffB, admin] = await Promise.all(
    (["staff", "staff", "admin"] as const).map((role, i) =>
      db.user.create({
        data: { supabaseId: `test-shift-${i}-${stamp}`, email: `shift-${i}-${stamp}@example.com`, role },
      })
    )
  );
});

afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: orderIds } } });
  await db.tillShift.deleteMany({ where: { id: { in: shiftIds } } });
  await db.cashWithdrawal.deleteMany({ where: { recordedByUserId: { in: [staffA.id, staffB.id, admin.id] } } });
  await db.auditLog.deleteMany({ where: { actorUserId: { in: [staffA.id, staffB.id, admin.id] } } });
  await db.user.deleteMany({ where: { id: { in: [staffA.id, staffB.id, admin.id] } } });
  await db.$disconnect();
});

async function counterSale(createdAt: Date, totalCents: number, paymentMethod: "cash" | "card") {
  const order = await db.order.create({
    data: {
      channel: "in_store",
      status: "delivered",
      paymentMethod,
      subtotalCents: totalCents,
      shippingName: "",
      shippingPhone: "",
      shippingLine1: "",
      shippingCity: "",
      shippingPostalCode: "",
      shippingCountry: "",
      createdAt,
    },
  });
  orderIds.push(order.id);
}

describe("shift figures", () => {
  it("counts counter sales by payment method inside the window only", async () => {
    const start = new Date("2002-03-04T08:00:00Z");
    const end = new Date("2002-03-04T14:00:00Z");
    await counterSale(new Date("2002-03-04T09:00:00Z"), 12000, "cash");
    await counterSale(new Date("2002-03-04T10:00:00Z"), 5000, "card");
    await counterSale(new Date("2002-03-04T15:00:00Z"), 9900, "cash");

    const figures = await getShiftFigures(start, end);
    expect(figures.sales.count).toBe(2);
    expect(figures.sales.cash.cents).toBe(12000);
    expect(figures.sales.card.cents).toBe(5000);
    expect(figures.cashNetCents).toBe(12000);
  });
});

describe("shifts", () => {
  it("allows one open shift, ended by its holder with a blind count", async () => {
    actAs(staffA);
    const first = await startShift({ openingCashCents: 20000 });
    expect(first.success).toBe(true);
    if (!first.success) return;
    shiftIds.push(first.shiftId);

    actAs(staffB);
    expect(await startShift({ openingCashCents: 0 })).toEqual({ success: false, code: "alreadyOpen" });
    expect(await endShift({ shiftId: first.shiftId, countedCashCents: 1 })).toEqual({
      success: false,
      code: "notYours",
    });

    actAs(staffA);
    const ended = await endShift({ shiftId: first.shiftId, countedCashCents: 20000, note: "ok" });
    expect(ended.success).toBe(true);
    if (!ended.success) return;
    const row = await db.tillShift.findUniqueOrThrow({ where: { id: first.shiftId } });
    expect(row).toMatchObject({ userId: staffA.id, countedCashCents: 20000, closedByUserId: staffA.id });
    expect(row.expectedCashCents).toBe(ended.expectedCashCents);
    expect(ended.differenceCents).toBe(20000 - ended.expectedCashCents);

    // Staff can't recount; the next shift gets the next number.
    expect(await endShift({ shiftId: first.shiftId, countedCashCents: 1 })).toEqual({
      success: false,
      code: "alreadyClosed",
    });
    actAs(staffB);
    const second = await startShift({ openingCashCents: 20000 });
    expect(second.success).toBe(true);
    if (!second.success) return;
    shiftIds.push(second.shiftId);
    const secondRow = await db.tillShift.findUniqueOrThrow({ where: { id: second.shiftId } });
    expect(secondRow.number).toBe(row.number + 1);

    // An admin can end someone else's shift, and correct a count.
    actAs(admin);
    expect((await endShift({ shiftId: second.shiftId, countedCashCents: 19000 })).success).toBe(true);
    const recount = await endShift({ shiftId: first.shiftId, countedCashCents: 19500 });
    expect(recount.success).toBe(true);
    expect((await db.tillShift.findUniqueOrThrow({ where: { id: first.shiftId } })).countedCashCents).toBe(19500);
  });

  it("is staff-only", async () => {
    actAs(null);
    await expect(startShift({ openingCashCents: 0 })).rejects.toBeInstanceOf(RedirectSignal);
  });
});

describe("cash withdrawals", () => {
  async function expectedMatchesFigures(shiftId: string) {
    const row = await db.tillShift.findUniqueOrThrow({ where: { id: shiftId } });
    const figures = await getShiftFigures(row.openedAt, row.closedAt ?? new Date());
    expect(row.expectedCashCents).toBe(row.openingCashCents + figures.cashNetCents);
    return { row, figures };
  }

  it("goes into the open shift, never between shifts, and isn't an expense", async () => {
    actAs(staffA);
    expect(await recordWithdrawal({ amountCents: 3000 })).toEqual({ success: false, code: "noShift" });
    expect(await recordWithdrawal({ amountCents: 0 })).toEqual({ success: false, code: "invalid" });

    const started = await startShift({ openingCashCents: 10000 });
    expect(started.success).toBe(true);
    if (!started.success) return;
    shiftIds.push(started.shiftId);
    const shift = await db.tillShift.findUniqueOrThrow({ where: { id: started.shiftId } });

    const before = await getShiftFigures(shift.openedAt, new Date(Date.now() + 1000));
    const res = await recordWithdrawal({ amountCents: 3000, note: "owner" });
    expect(res.success).toBe(true);
    const after = await getShiftFigures(shift.openedAt, new Date(Date.now() + 1000));
    expect(after.withdrawals.cents - before.withdrawals.cents).toBe(3000);
    expect(after.cashOutCents).toBe(before.cashOutCents); // not an expense

    const ended = await endShift({ shiftId: started.shiftId, countedCashCents: 7000 });
    expect(ended.success).toBe(true);
    await expectedMatchesFigures(started.shiftId);
  });

  it("lets only the owner add one to an ended shift, or delete one, and refreshes its expected cash", async () => {
    actAs(staffA);
    const started = await startShift({ openingCashCents: 50000 });
    expect(started.success).toBe(true);
    if (!started.success) return;
    shiftIds.push(started.shiftId);
    await endShift({ shiftId: started.shiftId, countedCashCents: 41500 });
    const { row: endedRow } = await expectedMatchesFigures(started.shiftId);

    expect(await recordWithdrawal({ amountCents: 8500, shiftId: started.shiftId })).toEqual({
      success: false,
      code: "notAllowed",
    });

    actAs(admin);
    const added = await recordWithdrawal({ amountCents: 8500, shiftId: started.shiftId, note: "taken home" });
    expect(added.success).toBe(true);
    if (!added.success) return;
    const withdrawal = await db.cashWithdrawal.findUniqueOrThrow({ where: { id: added.withdrawalId } });
    expect(withdrawal.createdAt < endedRow.closedAt!).toBe(true);
    expect(withdrawal.createdAt >= endedRow.openedAt).toBe(true);
    expect(withdrawal.businessDate).toBe(endedRow.businessDate);

    const { row: refreshed } = await expectedMatchesFigures(started.shiftId);
    expect(endedRow.expectedCashCents! - refreshed.expectedCashCents!).toBe(8500);
    expect(refreshed.countedCashCents).toBe(41500);

    actAs(staffA);
    expect(await deleteWithdrawal({ withdrawalId: added.withdrawalId })).toEqual({
      success: false,
      code: "notAllowed",
    });
    actAs(admin);
    expect((await deleteWithdrawal({ withdrawalId: added.withdrawalId })).success).toBe(true);
    expect(await db.cashWithdrawal.findUnique({ where: { id: added.withdrawalId } })).toBeNull();
    const { row: afterDelete } = await expectedMatchesFigures(started.shiftId);
    expect(afterDelete.expectedCashCents).toBe(endedRow.expectedCashCents);
  });
});
