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
const { addProductVariant, createProduct, duplicateProduct, updateProductVariant } = await import(
  "./products"
);

const stamp = Date.now();
let adminSupabaseId: string;
let adminId: string;
let brandId: string;
let productId: string;
let copyId: string | undefined;
const createdIds: string[] = [];

beforeAll(async () => {
  adminSupabaseId = `test-admin-sku-${stamp}`;
  const admin = await db.user.create({
    data: {
      supabaseId: adminSupabaseId,
      email: `admin-sku-test-${stamp}@example.com`,
      role: "admin",
    },
  });
  adminId = admin.id;
  const brand = await db.brand.create({ data: { name: "Lee", slug: `lee-sku-test-${stamp}` } });
  brandId = brand.id;
  const product = await db.product.create({
    data: {
      title: `SKU test ${stamp}`,
      slug: `sku-test-${stamp}`,
      basePriceCents: 10000,
      brandId,
      variants: { create: [{ sku: `MANUAL-${stamp}`, size: "30", color: "Black" }] },
    },
  });
  productId = product.id;
  authState.supabaseId = adminSupabaseId;
});

afterAll(async () => {
  await db.product.deleteMany({
    where: { id: { in: [productId, ...(copyId ? [copyId] : []), ...createdIds] } },
  });
  await db.brand.delete({ where: { id: brandId } });
  await db.auditLog.deleteMany({ where: { actorUserId: adminId } });
  await db.user.delete({ where: { id: adminId } });
});

describe("automatic SKUs", () => {
  it("creates a readable SKU when a variant is added without one", async () => {
    const result = await addProductVariant({
      productId,
      sku: undefined,
      size: "32",
      color: "كحلي",
      inventoryQuantity: 0,
    });
    expect(result).toEqual({ success: true });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId, size: "32" } });
    expect(variant.sku).toMatch(/^LEE-\d{4}-32-NAVY$/);
  });

  it("keeps a SKU the admin typed", async () => {
    await addProductVariant({
      productId,
      sku: `OWN-${stamp}`,
      size: "34",
      color: "Black",
      inventoryQuantity: 0,
    });
    const variant = await db.productVariant.findFirstOrThrow({ where: { productId, size: "34" } });
    expect(variant.sku).toBe(`OWN-${stamp}`);
  });

  it("adds a suffix instead of failing when the automatic SKU is taken", async () => {
    const auto = await db.productVariant.findFirstOrThrow({ where: { productId, size: "32" } });
    // Free up size 32 / navy, then take its automatic SKU with another variant.
    await db.productVariant.update({
      where: { id: auto.id },
      data: { color: "Navy old", sku: `TMP-${stamp}` },
    });
    const holder = await db.productVariant.findFirstOrThrow({ where: { productId, size: "34" } });
    await db.productVariant.update({ where: { id: holder.id }, data: { sku: auto.sku } });

    const result = await addProductVariant({
      productId,
      sku: undefined,
      size: "32",
      color: "Navy",
      inventoryQuantity: 0,
    });
    expect(result).toEqual({ success: true });
    const added = await db.productVariant.findFirstOrThrow({
      where: { productId, size: "32", color: "Navy" },
    });
    expect(added.sku).toBe(`${auto.sku}-2`);
  });

  it("makes a new SKU when the admin clears it", async () => {
    const manual = await db.productVariant.findFirstOrThrow({ where: { productId, size: "30" } });
    const result = await updateProductVariant({
      variantId: manual.id,
      sku: "",
      size: "30",
      color: "Black",
    });
    expect(result).toEqual({ success: true });
    const updated = await db.productVariant.findUniqueOrThrow({ where: { id: manual.id } });
    expect(updated.sku).toMatch(/^LEE-\d{4}-30-BLACK$/);
  });

  it("gives a copied product its own automatic SKUs", async () => {
    const result = await duplicateProduct({ productId });
    expect(result.success).toBe(true);
    copyId = result.newProductId;
    const copyVariants = await db.productVariant.findMany({ where: { productId: copyId } });
    const originalNumber = (
      await db.productVariant.findFirstOrThrow({ where: { productId, size: "30" } })
    ).sku.split("-")[1];
    expect(copyVariants.length).toBeGreaterThan(0);
    for (const v of copyVariants) {
      expect(v.sku).toMatch(/^LEE-\d{4}-/);
      expect(v.sku.split("-")[1]).not.toBe(originalNumber);
    }
  });
});

describe("createProduct", () => {
  const code = `77${String(stamp).slice(-11)}`;
  const base = () => ({
    title: `Created ${stamp}`,
    slug: `sku-test-${stamp}`, // same slug as the fixture product: must get -2
    basePriceCents: 18900,
    status: "draft" as const,
    brandId,
    collectionIds: [],
  });

  it("creates every size/colour with stock, barcodes and automatic SKUs, and returns the id", async () => {
    const result = await createProduct({
      ...base(),
      variants: [
        { size: "32", color: "Navy", sku: undefined, barcode: `  ${code} `, inventoryQuantity: 4 },
        { size: "34", color: "Navy", sku: undefined, barcode: undefined, inventoryQuantity: 0 },
      ],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    createdIds.push(result.productId);
    const product = await db.product.findUniqueOrThrow({
      where: { id: result.productId },
      include: { variants: { orderBy: { size: "asc" } } },
    });
    expect(product.slug).toBe(`sku-test-${stamp}-2`);
    expect(product.variants.map((v) => [v.size, v.inventoryQuantity, v.barcode])).toEqual([
      ["32", 4, code],
      ["34", 0, null],
    ]);
    expect(product.variants[0]?.sku).toMatch(/^LEE-\d{4}-32-NAVY$/);
  });

  it("refuses a barcode that's already linked, and creates nothing", async () => {
    const before = await db.product.count({ where: { brandId } });
    const result = await createProduct({
      ...base(),
      variants: [{ size: "36", color: "Navy", sku: undefined, barcode: code, inventoryQuantity: 1 }],
    });
    expect(result).toMatchObject({ success: false, errorCode: "barcodeTaken", barcode: code });
    expect(await db.product.count({ where: { brandId } })).toBe(before);
  });

  it("refuses the same barcode on two sizes, and Arabic-keyboard scans", async () => {
    const twice = await createProduct({
      ...base(),
      variants: [
        { size: "1", color: "A", sku: undefined, barcode: "55550001", inventoryQuantity: 0 },
        { size: "2", color: "A", sku: undefined, barcode: "55550001", inventoryQuantity: 0 },
      ],
    });
    expect(twice).toMatchObject({ success: false, errorCode: "barcodeDuplicate" });
    const arabic = await createProduct({
      ...base(),
      variants: [{ size: "1", color: "A", sku: undefined, barcode: "ضصث", inventoryQuantity: 0 }],
    });
    expect(arabic).toMatchObject({ success: false, errorCode: "barcodeArabic" });
  });
});
