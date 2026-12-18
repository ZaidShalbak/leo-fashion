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
const { applyStockCount, scanLookup, searchProductsForLink } = await import("./scan");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
let staffUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string };
let productId: string;
let m: string; // 10 in stock
let l: string; // 4 in stock
const code = `29${String(stamp).slice(-11)}`;

async function stock(variantId: string) {
  return (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).inventoryQuantity;
}

beforeAll(async () => {
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-scan-${stamp}`, email: `staff-scan-test-${stamp}@example.com`, role: "staff" },
  });
  customerUser = await db.user.create({
    data: { supabaseId: `test-customer-scan-${stamp}`, email: `customer-scan-test-${stamp}@example.com`, role: "customer" },
  });
  const product = await db.product.create({
    data: {
      title: `Test Product (admin/scan.test.ts) Jacket ${stamp}`,
      slug: `test-product-scan-${stamp}`,
      basePriceCents: 15000,
      variants: {
        create: [
          { sku: `TEST-SCAN-M-${stamp}`, size: "M", color: "Green", inventoryQuantity: 10, barcode: code },
          { sku: `TEST-SCAN-L-${stamp}`, size: "L", color: "Green", inventoryQuantity: 4, priceOverrideCents: 16000 },
        ],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  m = product.variants.find((v) => v.size === "M")!.id;
  l = product.variants.find((v) => v.size === "L")!.id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorUserId: staffUser.id } });
  await db.product.delete({ where: { id: productId } }).catch(() => {});
  for (const user of [staffUser, customerUser]) {
    await db.user.delete({ where: { id: user.id } }).catch(() => {});
  }
  await db.$disconnect();
});

describe("gating", () => {
  it("is staff-only", async () => {
    actAs(customerUser);
    await expect(scanLookup(code)).rejects.toMatchObject({ url: "/" });
    await expect(applyStockCount({ lines: [{ variantId: m, counted: 0, baseline: 10 }] })).rejects.toMatchObject({ url: "/" });
    expect(await stock(m)).toBe(10);
  });
});

describe("scanLookup", () => {
  it("returns the scanned item with every size and its stock", async () => {
    actAs(staffUser);
    const arabicDigits = code.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
    const result = await scanLookup(arabicDigits);
    expect(result).toMatchObject({ success: true, variantId: m });
    if (!result.success) return;
    expect(result.product.variants).toEqual([
      { variantId: l, size: "L", color: "Green", stock: 4, priceCents: 16000, barcode: null },
      { variantId: m, size: "M", color: "Green", stock: 10, priceCents: 15000, barcode: code },
    ]);
  });

  it("reports unknown codes and Arabic-layout letters", async () => {
    actAs(staffUser);
    expect(await scanLookup("0000000000000")).toEqual({ success: false, code: "notFound", barcode: "0000000000000" });
    expect(await scanLookup("ضصث")).toEqual({ success: false, code: "arabicKeyboard" });
  });
});

describe("searchProductsForLink", () => {
  it("finds products by title or SKU", async () => {
    actAs(staffUser);
    const byTitle = await searchProductsForLink(`Jacket ${stamp}`);
    expect(byTitle.map((p) => p.productId)).toEqual([productId]);
    const bySku = await searchProductsForLink(`TEST-SCAN-L-${stamp}`);
    expect(bySku.map((p) => p.productId)).toEqual([productId]);
  });
});

describe("applyStockCount", () => {
  it("sets counted stock, keeps sales made during the count, and logs it", async () => {
    actAs(staffUser);
    // M was scanned at 10 and counted 7, then 2 sold before applying.
    await db.productVariant.update({ where: { id: m }, data: { inventoryQuantity: 8 } });
    const result = await applyStockCount({
      lines: [
        { variantId: m, counted: 7, baseline: 10 },
        { variantId: l, counted: 4, baseline: 4 }, // unchanged
      ],
    });
    expect(result).toEqual({ success: true, changed: 1 });
    expect(await stock(m)).toBe(5);
    expect(await stock(l)).toBe(4);

    const audit = await db.auditLog.findFirst({
      where: { actorUserId: staffUser.id, action: "inventory.adjust", targetId: m },
    });
    expect(audit?.metadata).toMatchObject({ reason: "Stock count", previousQuantity: 8, newQuantity: 5, counted: 7 });
  });

  it("sets an item that wasn't found to zero", async () => {
    actAs(staffUser);
    expect(await applyStockCount({ lines: [{ variantId: l, counted: 0, baseline: 4 }] })).toEqual({
      success: true,
      changed: 1,
    });
    expect(await stock(l)).toBe(0);
  });

  it("refuses unknown items without changing anything", async () => {
    actAs(staffUser);
    const before = await stock(m);
    expect(
      await applyStockCount({
        lines: [
          { variantId: m, counted: 1, baseline: before },
          { variantId: "ckzzzzzzzzzzzzzzzzzzzzzzz", counted: 1, baseline: 1 },
        ],
      })
    ).toEqual({ success: false, code: "notFound" });
    expect(await stock(m)).toBe(before);
  });
});
