"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { db } from "@/server/db";
import { findVariantIdByBarcode } from "@/server/barcodeLookup";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { hasArabicLetters } from "@/lib/barcode";
import { localize } from "@/lib/localizedContent";
import { stockAfterCount } from "@/lib/stockCount";
import { lookupBarcodeSchema } from "@/lib/validators/barcode";
import {
  applyStockCountSchema,
  searchProductsForLinkSchema,
  type ApplyStockCountInput,
} from "@/lib/validators/scan";

// The phone scanner page (/admin/scan): stock checks, linking barcodes and
// stock counts. Error codes are translated on the page (AdminScan).

export type ScanProduct = {
  productId: string;
  title: string;
  imageUrl: string | null;
  variants: {
    variantId: string;
    size: string;
    color: string;
    stock: number;
    priceCents: number;
    barcode: string | null;
  }[];
};

export type ScanLookupResult =
  | { success: true; variantId: string; product: ScanProduct }
  | { success: false; code: "invalid" | "arabicKeyboard" | "notFound"; barcode?: string };

const productInclude = {
  images: { orderBy: { position: "asc" as const }, select: { url: true, color: true } },
  variants: { orderBy: [{ size: "asc" as const }, { color: "asc" as const }] },
};

type ProductWithVariants = Awaited<
  ReturnType<typeof db.product.findFirstOrThrow<{ include: typeof productInclude }>>
>;

function toScanProduct(product: ProductWithVariants, locale: string, color?: string): ScanProduct {
  const image =
    (color ? product.images.find((i) => i.color === color) : undefined) ?? product.images[0] ?? null;
  return {
    productId: product.id,
    title: localize(product.title, product.titleAr, locale),
    imageUrl: image?.url ?? null,
    variants: product.variants.map((v) => ({
      variantId: v.id,
      size: v.size,
      color: v.color,
      stock: v.inventoryQuantity,
      priceCents: v.priceOverrideCents ?? product.basePriceCents,
      barcode: v.barcode,
    })),
  };
}

/**
 * A scanned code → the item it's linked to, with every size and color of
 * that product and their live stock.
 */
export async function scanLookup(barcode: string): Promise<ScanLookupResult> {
  await requireStaff();
  const parsed = lookupBarcodeSchema.safeParse({ barcode });
  if (!parsed.success) {
    return { success: false, code: hasArabicLetters(barcode) ? "arabicKeyboard" : "invalid" };
  }

  const variantId = await findVariantIdByBarcode(parsed.data.barcode);
  const variant = variantId
    ? await db.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, color: true, product: { include: productInclude } },
      })
    : null;
  if (!variant) return { success: false, code: "notFound", barcode: parsed.data.barcode };

  const locale = await getLocale();
  return { success: true, variantId: variant.id, product: toScanProduct(variant.product, locale, variant.color) };
}

/** Products matching a search, for linking an unknown barcode to a size and color. */
export async function searchProductsForLink(query: string): Promise<ScanProduct[]> {
  await requireStaff();
  const parsed = searchProductsForLinkSchema.safeParse({ query });
  if (!parsed.success) return [];
  const q = parsed.data.query;

  const products = await db.product.findMany({
    where: {
      variants: { some: {} },
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { titleAr: { contains: q, mode: "insensitive" } },
        { brand: { name: { contains: q, mode: "insensitive" } } },
        { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
      ],
    },
    orderBy: { title: "asc" },
    take: 20,
    include: productInclude,
  });
  const locale = await getLocale();
  return products.map((product) => toScanProduct(product, locale));
}

export type ApplyStockCountResult =
  | { success: true; changed: number }
  | { success: false; code: "invalid" | "notFound" };

/**
 * Applies a finished stock count. Each item's stock becomes what was
 * counted, plus whatever sold or came back since it was first scanned
 * (see stockAfterCount), so a sale during the count isn't wiped out.
 * Every change is a normal stock adjustment in the audit log, with the
 * reason "Stock count".
 */
export async function applyStockCount(input: ApplyStockCountInput): Promise<ApplyStockCountResult> {
  const user = await requireStaff();
  const parsed = applyStockCountSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { lines } = parsed.data;

  const changed = await db.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) } },
      select: { id: true },
    });
    if (variants.length !== lines.length) return null;

    let count = 0;
    for (const line of lines) {
      // Lock the row so a sale can't slip in between reading and writing.
      const [row] = await tx.$queryRaw<{ inventoryQuantity: number }[]>`
        SELECT "inventoryQuantity" FROM "ProductVariant" WHERE id = ${line.variantId} FOR UPDATE`;
      const current = row!.inventoryQuantity;
      const next = stockAfterCount(line.counted, line.baseline, current);
      if (next === current) continue;

      await tx.productVariant.update({
        where: { id: line.variantId },
        data: { inventoryQuantity: next },
      });
      await logAudit(
        {
          actorUserId: user.id,
          action: "inventory.adjust",
          targetType: "ProductVariant",
          targetId: line.variantId,
          metadata: {
            delta: next - current,
            reason: "Stock count",
            previousQuantity: current,
            newQuantity: next,
            counted: line.counted,
          },
        },
        tx
      );
      count += 1;
    }
    return count;
  });

  if (changed === null) return { success: false, code: "notFound" };
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  return { success: true, changed };
}
