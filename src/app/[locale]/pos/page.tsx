import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { getPosMaxDiscountPercent } from "@/server/settings";
import { requireStaff } from "@/server/auth";
import { getShiftControlsProps } from "@/server/shiftInfo";
import { localize } from "@/lib/localizedContent";
import { effectivePriceCents } from "@/lib/cart-totals";
import { getBestSaleForProduct, getSaleAdjustedPriceCents } from "@/lib/sales";
import { PosScreen, type PosProduct } from "@/components/pos/PosScreen";

export default async function PosPage({ params }: PageProps<"/[locale]/pos">) {
  const seller = await requireStaff();
  const { locale } = await params;
  const t = await getTranslations("Pos");

  const now = new Date();
  const [products, sales, maxDiscountPercent] = await Promise.all([
    db.product.findMany({
      // Archived products don't clutter the grid, but stay sellable by
      // barcode (createInStoreSale doesn't check product status).
      where: { status: { not: "archived" }, variants: { some: {} } },
      orderBy: { title: "asc" },
      include: {
        brand: { select: { name: true, nameAr: true } },
        images: { orderBy: { position: "asc" }, select: { url: true, color: true } },
        collections: { select: { collectionId: true } },
        variants: { orderBy: [{ size: "asc" }, { color: "asc" }] },
      },
    }),
    db.sale.findMany({ where: { isActive: true } }),
    getPosMaxDiscountPercent(seller),
  ]);

  // Display prices only: createInStoreSale recomputes every price from the
  // database when the sale is completed.
  const catalog: PosProduct[] = products.map((product) => {
    const bestSale = getBestSaleForProduct(
      sales,
      { brandId: product.brandId, collectionIds: product.collections.map((c) => c.collectionId) },
      now
    );
    const general = product.images.find((i) => i.color === null) ?? product.images[0];
    return {
      id: product.id,
      title: localize(product.title, product.titleAr, locale),
      brandName: product.brand ? localize(product.brand.name, product.brand.nameAr, locale) : null,
      imageUrl: general?.url ?? null,
      variants: product.variants.map((variant) => {
        const { priceCents, compareAtCents } = getSaleAdjustedPriceCents(
          effectivePriceCents(product.basePriceCents, variant.priceOverrideCents),
          bestSale
        );
        return {
          id: variant.id,
          size: variant.size,
          color: variant.color,
          stock: variant.inventoryQuantity,
          barcode: variant.barcode,
          priceCents,
          compareAtCents,
          imageUrl: product.images.find((i) => i.color === variant.color)?.url ?? general?.url ?? null,
        };
      }),
    };
  });

  const shiftControls = await getShiftControlsProps(seller, locale);

  return (
    <PosScreen
      shiftControls={shiftControls}
      products={catalog}
      staffName={seller.name ?? seller.email}
      locale={locale === "ar" ? "ar" : "en"}
      title={t("heading")}
      maxDiscountPercent={maxDiscountPercent}
    />
  );
}
