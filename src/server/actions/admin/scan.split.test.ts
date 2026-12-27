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
const { finishSplit, scanLookup, splitToSize } = await import("./scan");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
const A = `71${stamp}`;
const B = `72${stamp}`;
const C = `73${stamp}`;
let staffUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string };
let productId: string;
let oneSizeId: string;

beforeAll(async () => {
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-split-${stamp}`, email: `staff-split-${stamp}@example.com`, role: "staff" },
  });
  customerUser = await db.user.create({
    data: { supabaseId: `test-cust-split-${stamp}`, email: `cust-split-${stamp}@example.com`, role: "customer" },
  });
  // Shaped like a Hesabate import: one "One size" per colour, holding the
  // main barcode and the other sizes' tags as extras.
  const product = await db.product.create({
    data: {
      title: `Test Product (scan.split.test.ts) Hoodie ${stamp}`,
      slug: `test-product-split-${stamp}`,
      basePriceCents: 16000,
      variants: {
        create: [
          {
            sku: `TEST-SPLIT-${stamp}`,
            size: "One size",
            color: "Navy Blazer",
            inventoryQuantity: 5,
            priceOverrideCents: 18000,
            costCents: 5200,
            barcode: A,
            extraBarcodes: { create: [{ barcode: B }, { barcode: C }] },
          },
        ],
      },
    },
    include: { variants: true },
  });
  productId = product.id;
  oneSizeId = product.variants[0]!.id;
});

afterAll(async () => {
  await db.product.deleteMany({ where: { id: productId } });
  await db.auditLog.deleteMany({ where: { actorUserId: staffUser.id } });
  await db.user.deleteMany({ where: { id: { in: [staffUser.id, customerUser.id] } } });
  await db.$disconnect();
});

async function variants() {
  return db.productVariant.findMany({
    where: { productId },
    include: { extraBarcodes: { select: { barcode: true } } },
    orderBy: { size: "asc" },
  });
}

describe("split sizes", () => {
  it("is staff-only and checks its input", async () => {
    actAs(customerUser);
    await expect(splitToSize({ barcode: A, size: "M", quantity: 1 })).rejects.toBeInstanceOf(RedirectSignal);

    actAs(staffUser);
    expect(await splitToSize({ barcode: A, size: "one size", quantity: 1 })).toEqual({
      success: false,
      code: "sizeInvalid",
    });
    expect(await splitToSize({ barcode: `79${stamp}`, size: "M", quantity: 1 })).toEqual({
      success: false,
      code: "notFound",
    });
    expect(await finishSplit({ variantId: oneSizeId })).toEqual({ success: false, code: "notSplit" });
  });

  it("gives each tag its size, moving stock out of One size", async () => {
    actAs(staffUser);
    const first = await splitToSize({ barcode: A, size: "m", quantity: 2 });
    expect(first.success).toBe(true);

    let all = await variants();
    const m = all.find((v) => v.size === "M")!;
    expect(m).toMatchObject({
      color: "Navy Blazer",
      barcode: A,
      inventoryQuantity: 2,
      priceOverrideCents: 18000,
      costCents: 5200,
    });
    expect(m.sku).not.toBe(`TEST-SPLIT-${stamp}`);
    expect(all.find((v) => v.id === oneSizeId)).toMatchObject({ barcode: null, inventoryQuantity: 3 });

    // An extra tag → L.
    await splitToSize({ barcode: B, size: "L", quantity: 2 });
    // Another M tag: M already has a main barcode, so C becomes an extra,
    // and the recount 2 → 3 takes the last piece out of One size.
    await splitToSize({ barcode: C, size: "M", quantity: 3 });

    all = await variants();
    expect(all.find((v) => v.size === "L")).toMatchObject({ barcode: B, inventoryQuantity: 2 });
    expect(all.find((v) => v.size === "M")).toMatchObject({
      barcode: A,
      inventoryQuantity: 3,
      extraBarcodes: [{ barcode: C }],
    });
    expect(all.find((v) => v.id === oneSizeId)).toMatchObject({ inventoryQuantity: 0, extraBarcodes: [] });

    const audits = await db.auditLog.findMany({
      where: { actorUserId: staffUser.id, action: "inventory.adjust" },
    });
    expect(audits.length).toBeGreaterThanOrEqual(5);
  });

  it("finishes a colour by removing One size", async () => {
    actAs(staffUser);
    const done = await finishSplit({ variantId: oneSizeId });
    expect(done.success).toBe(true);
    const all = await variants();
    expect(all.map((v) => v.size).sort()).toEqual(["L", "M"]);

    const scanned = await scanLookup(C);
    expect(scanned.success && scanned.product.variants.find((v) => v.variantId === scanned.variantId)?.size).toBe("M");
  });
});
