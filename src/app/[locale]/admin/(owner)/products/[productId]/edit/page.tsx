import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ExternalLinkIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { EditProductForm } from "@/components/admin/EditProductForm";
import { VariantsManager } from "@/components/admin/VariantsManager";
import { ImageManager } from "@/components/admin/ImageManager";
import { FindPhotosByBarcode } from "@/components/admin/FindPhotosByBarcode";
import { barcodesByColor } from "@/lib/barcode";
import { FormCard } from "@/components/admin/NewProductForm";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/localizedContent";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/products/[productId]/edit">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminProducts" });
  return { title: t("metaTitleEdit") };
}

export default async function EditProductPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/products/[productId]/edit">) {
  const { productId, locale } = await params;
  const { photosFailed } = await searchParams;
  const photosFailedCount = Number(Array.isArray(photosFailed) ? photosFailed[0] : photosFailed) || 0;
  const t = await getTranslations("AdminProducts");

  const [product, collections, brands] = await Promise.all([
    db.product.findUnique({
      where: { id: productId },
      include: {
        variants: { orderBy: { sku: "asc" }, include: { extraBarcodes: { select: { barcode: true } } } },
        collections: true,
        images: { orderBy: { position: "asc" } },
      },
    }),
    db.collection.findMany({ orderBy: { title: "asc" } }),
    db.brand.findMany({ orderBy: { name: "asc" } }),
  ]);

  if (!product) notFound();

  const totalStock = product.variants.reduce((sum, v) => sum + v.inventoryQuantity, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("editProductHeading")}</h1>
          <p className="text-muted-foreground mt-1">
            {localize(product.title, product.titleAr, locale)}
          </p>
        </div>
        <Link
          href={`/products/${product.slug}`}
          target="_blank"
          className="border-border hover:bg-muted inline-flex min-h-10 items-center gap-2 rounded-lg border bg-white px-4 font-semibold"
        >
          <ExternalLinkIcon className="size-4" aria-hidden="true" />
          {t("viewInStore")}
        </Link>
      </div>

      {photosFailedCount > 0 && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          {t("photosFailed", { count: photosFailedCount })}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-6">
          <FormCard title={t("settingsHeading")}>
            <EditProductForm
              product={{
                id: product.id,
                title: product.title,
                slug: product.slug,
                description: product.description,
                titleAr: product.titleAr,
                descriptionAr: product.descriptionAr,
                basePriceCents: product.basePriceCents,
                status: product.status,
                brandId: product.brandId,
                collectionIds: product.collections.map((c) => c.collectionId),
              }}
              collections={collections}
              brands={brands}
            />
          </FormCard>

          <FormCard title={t("imagesHeading")} hint={t("photosHint")}>
            <ImageManager
              productId={product.id}
              images={product.images}
              colors={[...new Set(product.variants.map((v) => v.color))]}
            />
            <FindPhotosByBarcode groups={barcodesByColor(product.variants)} />
          </FormCard>

        </div>

        <div className="space-y-6">
          <FormCard title={t("stockHeading")}>
            <p className="text-3xl font-bold">{t("stockPieces", { count: totalStock })}</p>
            <ul className="divide-border divide-y text-sm">
              {product.variants.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-1.5">
                  <span>
                    {v.size} · {v.color}
                  </span>
                  <span
                    className={
                      v.inventoryQuantity <= 0
                        ? "font-semibold text-red-700"
                        : v.inventoryQuantity <= LOW_STOCK_THRESHOLD
                          ? "font-semibold text-amber-700"
                          : "font-semibold"
                    }
                  >
                    {v.inventoryQuantity}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground text-sm">{t("stockOnInventory")}</p>
            <Link href="/admin/inventory" className="text-primary text-sm font-semibold">
              {t("openInventory")}
            </Link>
          </FormCard>
        </div>
      </div>

      <FormCard title={t("sizesColoursHeading")} hint={t("skuAutoHint")}>
        <div className="overflow-x-auto">
          <VariantsManager productId={product.id} variants={product.variants} />
        </div>
      </FormCard>
    </div>
  );
}
