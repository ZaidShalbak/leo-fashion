// @vitest-environment node
//
// Integration tests against the real local dev database, same setup as
// till.test.ts: real requireAdmin/requireStaff, with only next/headers and
// @supabase/ssr mocked to pick the signed-in user.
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

// A shop day in 2002, which no other test file uses.
const TODAY = "2002-06-10";
vi.mock("@/lib/businessDay", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/businessDay")>()),
  businessDateOf: () => TODAY,
}));

const { db } = await import("@/server/db");
const finance = await import("./finance");
const { getDayReport } = await import("@/server/dayReport");
const { getFinanceReport, getSupplierSummaries } = await import("@/server/finance");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
let adminUser: { id: string; supabaseId: string };
let staffUser: { id: string; supabaseId: string };
let supplierId: string;
let variantM: string;
let variantL: string;

beforeAll(async () => {
  adminUser = await db.user.create({
    data: { supabaseId: `test-admin-fin-${stamp}`, email: `admin-fin-${stamp}@example.com`, role: "admin" },
  });
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-fin-${stamp}`, email: `staff-fin-${stamp}@example.com`, role: "staff" },
  });
  const product = await db.product.create({
    data: {
      title: `Test Product (finance.test.ts) ${stamp}`,
      slug: `test-product-finance-${stamp}`,
      basePriceCents: 20000,
      variants: {
        create: [
          { sku: `TEST-FIN-M-${stamp}`, size: "M", color: "Navy", inventoryQuantity: 2, barcode: `9${stamp}` },
          { sku: `TEST-FIN-L-${stamp}`, size: "L", color: "Navy", inventoryQuantity: 0 },
        ],
      },
    },
    include: { variants: { orderBy: { size: "desc" } } },
  });
  variantM = product.variants.find((v) => v.size === "M")!.id;
  variantL = product.variants.find((v) => v.size === "L")!.id;
});

afterAll(async () => {
  await db.purchase.deleteMany({ where: { createdByUserId: adminUser.id } });
  await db.supplierPayment.deleteMany({ where: { createdByUserId: adminUser.id } });
  await db.supplier.deleteMany({ where: { name: { contains: `(finance.test.ts ${stamp})` } } });
  await db.expense.deleteMany({ where: { createdByUserId: { in: [adminUser.id, staffUser.id] } } });
  await db.product.deleteMany({ where: { slug: `test-product-finance-${stamp}` } });
  await db.auditLog.deleteMany({ where: { actorUserId: { in: [adminUser.id, staffUser.id] } } });
  await db.user.deleteMany({ where: { id: { in: [adminUser.id, staffUser.id] } } });
  await db.$disconnect();
});

describe("suppliers and purchases", () => {
  it("are admin-only", async () => {
    actAs(staffUser);
    await expect(finance.createSupplier({ name: "X" })).rejects.toBeInstanceOf(RedirectSignal);
    await expect(
      finance.createPurchase({ supplierId: "x", purchaseDate: TODAY, lines: [], paidCents: 0 })
    ).rejects.toBeInstanceOf(RedirectSignal);
  });

  it("adds a purchase to stock, sets the cost, and records what's owed", async () => {
    actAs(adminUser);
    const created = await finance.createSupplier({ name: `Denim Co (finance.test.ts ${stamp})`, phone: "0599000000" });
    expect(created.success).toBe(true);
    supplierId = created.success ? created.id : "";

    // Found by barcode.
    const found = await finance.searchVariantsForPurchase(`9${stamp}`);
    expect(found.map((f) => f.variantId)).toEqual([variantM]);

    expect(
      await finance.createPurchase({
        supplierId,
        purchaseDate: TODAY,
        lines: [{ variantId: variantM, quantity: 3, unitCostCents: 5000 }],
        paidCents: 20000,
        paidMethod: "cash",
      })
    ).toEqual({ success: false, code: "paidTooMuch" });

    const result = await finance.createPurchase({
      supplierId,
      purchaseDate: TODAY,
      lines: [
        { variantId: variantM, quantity: 3, unitCostCents: 5000 },
        { variantId: variantL, quantity: 2, unitCostCents: 5500 },
      ],
      paidCents: 10000,
      paidMethod: "cash",
      note: "First order",
    });
    expect(result.success).toBe(true);

    const [m, l] = await Promise.all([
      db.productVariant.findUniqueOrThrow({ where: { id: variantM } }),
      db.productVariant.findUniqueOrThrow({ where: { id: variantL } }),
    ]);
    expect([m.inventoryQuantity, m.costCents, l.inventoryQuantity, l.costCents]).toEqual([5, 5000, 2, 5500]);
    const audits = await db.auditLog.findMany({
      where: { actorUserId: adminUser.id, action: "inventory.adjust", targetId: { in: [variantM, variantL] } },
    });
    expect(audits).toHaveLength(2);

    // 150 + 110 = 260 bought, 100 paid now → 160 owed.
    const summary = (await getSupplierSummaries()).find((s) => s.id === supplierId)!;
    expect(summary).toMatchObject({ boughtCents: 26000, paidCents: 10000, owedCents: 16000, lastPurchaseDate: TODAY });
  });

  it("takes later payments off the balance", async () => {
    actAs(adminUser);
    expect(
      await finance.recordSupplierPayment({ supplierId, amountCents: 6000, method: "transfer", paidDate: TODAY })
    ).toEqual({ success: true });
    const summary = (await getSupplierSummaries()).find((s) => s.id === supplierId)!;
    expect(summary.owedCents).toBe(10000);
    expect(await finance.deleteSupplier(supplierId)).toEqual({ success: false, code: "supplierInUse" });
  });

  it("deletes a purchase only while its stock is still there", async () => {
    actAs(adminUser);
    const created = await finance.createPurchase({
      supplierId,
      purchaseDate: TODAY,
      lines: [{ variantId: variantL, quantity: 1, unitCostCents: 5500 }],
      paidCents: 0,
    });
    if (!created.success) throw new Error("purchase failed");

    // Sell everything of size L, then try to undo the purchase.
    await db.productVariant.update({ where: { id: variantL }, data: { inventoryQuantity: 0 } });
    expect(await finance.deletePurchase(created.id)).toEqual({ success: false, code: "stockAlreadySold" });
    expect(await db.purchase.count({ where: { id: created.id } })).toBe(1);

    await db.productVariant.update({ where: { id: variantL }, data: { inventoryQuantity: 4 } });
    expect(await finance.deletePurchase(created.id)).toEqual({ success: true });
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variantL } })).inventoryQuantity).toBe(3);
    expect(await db.purchase.count({ where: { id: created.id } })).toBe(0);
  });
});

describe("expenses", () => {
  it("lets staff record today's only, and only admins delete", async () => {
    actAs(staffUser);
    expect(
      await finance.createExpense({ category: "transport", amountCents: 1500, method: "cash", expenseDate: "2002-06-09" })
    ).toEqual({ success: false, code: "notToday" });
    expect(
      await finance.createExpense({ category: "transport", amountCents: 1500, method: "cash", expenseDate: TODAY })
    ).toEqual({ success: true });
    const expense = await db.expense.findFirstOrThrow({ where: { createdByUserId: staffUser.id } });
    await expect(finance.deleteExpense(expense.id)).rejects.toBeInstanceOf(RedirectSignal);

    actAs(adminUser);
    expect(
      await finance.createExpense({ category: "rent", amountCents: 100000, method: "transfer", expenseDate: "2002-06-01" })
    ).toEqual({ success: true });
  });
});

describe("cash and reports", () => {
  it("takes cash expenses and cash supplier payments out of the till", async () => {
    // Cash out on TODAY: 15.00 transport + 100.00 paid at purchase. The
    // transfer payment and the transfer rent don't touch the drawer.
    const report = await getDayReport(TODAY);
    expect(report.cashOut).toEqual({ expensesCents: 1500, suppliersCents: 10000, totalCents: 11500 });
    expect(report.cashNetCents).toBe(report.inStore.cash.cents - report.returns.cash.cents - 11500);
  });

  it("puts expenses and purchases in the month's report", async () => {
    const report = await getFinanceReport("month", TODAY);
    expect(report.expensesCents).toBe(101500);
    expect(report.expensesByCategory[0]).toEqual({ category: "rent", amountCents: 100000 });
    expect(report.purchasesCents).toBe(26000);
    expect(report.paidToSuppliersCents).toBe(16000);
  });
});
