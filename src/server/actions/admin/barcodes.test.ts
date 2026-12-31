// @vitest-environment node
//
// Integration tests against the real local dev database, using the same
// setup as orders.test.ts: real requireAdmin, with only next/headers and
// @supabase/ssr mocked so a test can choose which user is signed in.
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

const { db } = await import("@/server/db");
const { assignBarcode, clearBarcode, lookupBarcode, removeExtraBarcode } = await import("./barcodes");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
// A 13-digit code unique to this run, so reruns never collide with each other.
const CODE_A = `99${String(stamp).slice(-11)}`;
const CODE_B = `98${String(stamp).slice(-11)}`;

let adminUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string };
let staffUser: { id: string; supabaseId: string };
let productId: string;
let blackVariantId: string;
let navyVariantId: string;

beforeAll(async () => {
  adminUser = await db.user.create({
    data: {
      supabaseId: `test-admin-barcodes-${stamp}`,
      email: `admin-barcodes-test-${stamp}@example.com`,
      role: "admin",
    },
  });
  staffUser = await db.user.create({
    data: {
      supabaseId: `test-staff-barcodes-${stamp}`,
      email: `staff-barcodes-test-${stamp}@example.com`,
      role: "staff",
    },
  });
  customerUser = await db.user.create({
    data: {
      supabaseId: `test-customer-barcodes-${stamp}`,
      email: `customer-barcodes-test-${stamp}@example.com`,
      role: "customer",
    },
  });

  const product = await db.product.create({
    data: {
      title: "Test Product (admin/barcodes.test.ts)",
      slug: `test-product-admin-barcodes-${stamp}`,
      basePriceCents: 21900,
      status: "active",
      variants: {
        create: [
          { sku: `TEST-BC-BLK-${stamp}`, size: "32", color: "Black", inventoryQuantity: 4 },
          {
            sku: `TEST-BC-NVY-${stamp}`,
            size: "32",
            color: "Navy",
            inventoryQuantity: 0,
            priceOverrideCents: 23900,
          },
        ],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  blackVariantId = product.variants.find((v) => v.color === "Black")!.id;
  navyVariantId = product.variants.find((v) => v.color === "Navy")!.id;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorUserId: adminUser.id } });
  await db.product.delete({ where: { id: productId } }).catch(() => {});
  await db.user.delete({ where: { id: adminUser.id } }).catch(() => {});
  await db.user.delete({ where: { id: customerUser.id } }).catch(() => {});
  await db.user.delete({ where: { id: staffUser.id } }).catch(() => {});
  await db.$disconnect();
});

describe("requireStaff gating", () => {
  it("redirects a signed-out caller to /login", async () => {
    actAs(null);
    await expect(assignBarcode({ variantId: blackVariantId, barcode: CODE_A })).rejects.toMatchObject({
      url: "/login",
    });
  });

  it("redirects a customer away from all three actions", async () => {
    actAs(customerUser);
    await expect(assignBarcode({ variantId: blackVariantId, barcode: CODE_A })).rejects.toMatchObject({ url: "/" });
    await expect(clearBarcode({ variantId: blackVariantId })).rejects.toMatchObject({ url: "/" });
    await expect(lookupBarcode({ barcode: CODE_A })).rejects.toMatchObject({ url: "/" });
  });
});

describe("assignBarcode", () => {
  it("stores the normalized code, even when scanned as Arabic-Indic digits", async () => {
    actAs(adminUser);
    const arabicDigits = CODE_A.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]!);
    const result = await assignBarcode({ variantId: blackVariantId, barcode: arabicDigits });
    expect(result).toEqual({ success: true, barcode: CODE_A });

    const row = await db.productVariant.findUnique({ where: { id: blackVariantId } });
    expect(row!.barcode).toBe(CODE_A);

    const audit = await db.auditLog.findFirst({
      where: { actorUserId: adminUser.id, action: "variant.barcode.assign", targetId: blackVariantId },
    });
    expect(audit).not.toBeNull();
  });

  it("treats re-linking the same code to the same variant as a no-op success", async () => {
    actAs(adminUser);
    expect(await assignBarcode({ variantId: blackVariantId, barcode: CODE_A })).toEqual({
      success: true,
      barcode: CODE_A,
    });
  });

  it("refuses a code already linked to a different variant, naming that variant", async () => {
    actAs(adminUser);
    const result = await assignBarcode({ variantId: navyVariantId, barcode: CODE_A });
    expect(result).toEqual({
      success: false,
      code: "taken",
      takenBy: { productTitle: "Test Product (admin/barcodes.test.ts)", size: "32", color: "Black" },
    });
    const navy = await db.productVariant.findUnique({ where: { id: navyVariantId } });
    expect(navy!.barcode).toBeNull();
  });

  it("rejects malformed input, flagging an Arabic keyboard layout separately", async () => {
    actAs(adminUser);
    expect(await assignBarcode({ variantId: navyVariantId, barcode: "12" })).toMatchObject({
      success: false,
      code: "invalid",
    });
    expect(await assignBarcode({ variantId: navyVariantId, barcode: "ؤلا-١٢٣٤" })).toMatchObject({
      success: false,
      code: "arabicKeyboard",
    });
  });

  it("replaces a variant's existing code with a new one", async () => {
    actAs(adminUser);
    await assignBarcode({ variantId: navyVariantId, barcode: CODE_B });
    const result = await assignBarcode({ variantId: navyVariantId, barcode: `${CODE_B.slice(0, -1)}7` });
    expect(result.success).toBe(true);
    const navy = await db.productVariant.findUnique({ where: { id: navyVariantId } });
    expect(navy!.barcode).toBe(`${CODE_B.slice(0, -1)}7`);
  });
});

describe("lookupBarcode", () => {
  it("resolves a code to its variant with live price and stock (staff can look up too)", async () => {
    actAs(staffUser);
    const result = await lookupBarcode({ barcode: CODE_A });
    expect(result).toMatchObject({
      success: true,
      variant: {
        variantId: blackVariantId,
        productId,
        size: "32",
        color: "Black",
        barcode: CODE_A,
        priceCents: 21900,
        inventoryQuantity: 4,
      },
    });
  });

  it("uses the variant's price override when it has one", async () => {
    actAs(adminUser);
    const result = await lookupBarcode({ barcode: `${CODE_B.slice(0, -1)}7` });
    expect(result.success && result.variant.priceCents).toBe(23900);
  });

  it("reports an unknown code with its normalized form", async () => {
    actAs(adminUser);
    const unknown = `97${String(stamp).slice(-11)}`;
    expect(await lookupBarcode({ barcode: unknown })).toEqual({
      success: false,
      code: "notFound",
      barcode: unknown,
    });
  });
});

describe("clearBarcode", () => {
  it("removes the code, after which it no longer resolves", async () => {
    actAs(adminUser);
    expect(await clearBarcode({ variantId: blackVariantId })).toEqual({ success: true, barcode: null });
    const row = await db.productVariant.findUnique({ where: { id: blackVariantId } });
    expect(row!.barcode).toBeNull();
    expect(await lookupBarcode({ barcode: CODE_A })).toMatchObject({ success: false, code: "notFound" });
  });

  it("lets the freed code be linked to another variant", async () => {
    actAs(adminUser);
    expect(await assignBarcode({ variantId: navyVariantId, barcode: CODE_A })).toEqual({
      success: true,
      barcode: CODE_A,
    });
  });
});

describe("extra barcodes (VariantBarcode)", () => {
  const EXTRA = `96${String(stamp).slice(-11)}`;

  it("resolves an extra barcode to its variant", async () => {
    actAs(staffUser);
    await db.variantBarcode.create({ data: { variantId: blackVariantId, barcode: EXTRA } });
    const result = await lookupBarcode({ barcode: EXTRA });
    expect(result).toMatchObject({ success: true, variant: { variantId: blackVariantId, barcode: EXTRA } });
  });

  it("refuses to link another variant's extra barcode", async () => {
    actAs(adminUser);
    expect(await assignBarcode({ variantId: navyVariantId, barcode: EXTRA })).toMatchObject({
      success: false,
      code: "taken",
    });
  });

  it("promotes the variant's own extra barcode to its main one", async () => {
    actAs(adminUser);
    expect(await assignBarcode({ variantId: blackVariantId, barcode: EXTRA })).toEqual({
      success: true,
      barcode: EXTRA,
    });
    expect(await db.variantBarcode.count({ where: { barcode: EXTRA } })).toBe(0);
    const row = await db.productVariant.findUnique({ where: { id: blackVariantId } });
    expect(row!.barcode).toBe(EXTRA);
  });

  it("removes an extra barcode so the tag no longer finds the item", async () => {
    actAs(staffUser);
    const OTHER = `97${String(stamp).slice(-11)}`;
    await db.variantBarcode.create({ data: { variantId: navyVariantId, barcode: OTHER } });

    expect(await removeExtraBarcode({ variantId: blackVariantId, barcode: OTHER })).toEqual({
      success: false,
      code: "notFound",
    });
    expect(await removeExtraBarcode({ variantId: navyVariantId, barcode: OTHER })).toEqual({
      success: true,
      barcode: null,
    });
    expect(await db.variantBarcode.count({ where: { barcode: OTHER } })).toBe(0);
    expect(await lookupBarcode({ barcode: OTHER })).toMatchObject({ success: false, code: "notFound" });
  });
});
