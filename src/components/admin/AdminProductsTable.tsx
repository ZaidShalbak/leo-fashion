"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { ImageIcon } from "lucide-react";

import { Link } from "@/i18n/navigation";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { ProductStatusBadge } from "@/components/admin/ProductStatusBadge";
import { ProductStatusToggle } from "@/components/admin/ProductStatusToggle";
import { ProductRowMenu } from "@/components/admin/ProductRowMenu";
import { AdminProductsBulkBar } from "@/components/admin/AdminProductsBulkBar";
import { useProductSelection } from "@/hooks/useProductSelection";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";
import type { ProductRow } from "@/components/admin/adminProductRow";

export type { ProductRow };

/** Distinct sizes and colours of a product, for "6 sizes · 2 colours". */
export function sizeColourCounts(product: ProductRow) {
  return {
    sizes: new Set(product.variants.map((v) => v.size)).size,
    colours: new Set(product.variants.map((v) => v.color)).size,
  };
}

/** Stock total plus the one hint worth showing: a sold-out size, or low stock. */
export function stockSummary(product: ProductRow) {
  const total = product.variants.reduce((sum, v) => sum + v.inventoryQuantity, 0);
  const soldOut = product.variants.filter((v) => v.inventoryQuantity <= 0);
  return {
    total,
    allSoldOut: product.variants.length > 0 && soldOut.length === product.variants.length,
    soldOutSize: soldOut[0]?.size ?? null,
    low: total > 0 && total <= LOW_STOCK_THRESHOLD,
  };
}

export function ProductPrice({ product }: { product: ProductRow }) {
  if (product.salePriceCents === null) {
    return <span dir="ltr">{formatPriceCents(product.basePriceCents)}</span>;
  }
  return (
    <span className="inline-flex items-baseline gap-2" dir="ltr">
      <span className="font-semibold text-red-700">{formatPriceCents(product.salePriceCents)}</span>
      <span className="text-muted-foreground text-sm line-through">
        {formatPriceCents(product.basePriceCents)}
      </span>
    </span>
  );
}

export function StockCell({ product }: { product: ProductRow }) {
  const t = useTranslations("AdminProducts");
  const stock = stockSummary(product);
  if (stock.allSoldOut) {
    return <span className="font-semibold text-red-700">{t("stockSoldOut")}</span>;
  }
  return (
    <div className="leading-tight">
      <span className="font-semibold">{t("stockPieces", { count: stock.total })}</span>
      {stock.low ? (
        <span className="block text-sm font-medium text-amber-700">{t("stockLow")}</span>
      ) : stock.soldOutSize ? (
        <span className="block text-sm font-medium text-red-700">
          {t("stockSizeSoldOut", { size: stock.soldOutSize })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Client component so it can own checkbox selection for the bulk bar; the
 * rows themselves are fetched, localized and priced by the page.
 */
export function AdminProductsTable({ products }: { products: ProductRow[] }) {
  const t = useTranslations("AdminProducts");
  const { selectedIds, allSelected, toggleAll, toggleOne, clear } = useProductSelection(
    products.map((p) => p.id)
  );
  const statusLabel: Record<ProductRow["status"], string> = {
    draft: t("statusDraft"),
    active: t("statusActive"),
    archived: t("statusArchived"),
  };

  return (
    <div className="space-y-3">
      <AdminProductsBulkBar selectedIds={selectedIds} onCleared={clear} />

      <div className="border-border overflow-x-auto rounded-xl border">
        <table className="w-full text-[0.9375rem]">
          <thead className="bg-muted text-muted-foreground text-start text-sm font-bold">
            <tr>
              <th className="w-12 px-4 py-3 text-start">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label={t("selectAllProducts")}
                />
              </th>
              <th className="px-2 py-3 text-start">{t("productColumn")}</th>
              <th className="px-4 py-3 text-start">{t("categoryColumn")}</th>
              <th className="px-4 py-3 text-start">{t("priceColumn")}</th>
              <th className="px-4 py-3 text-start">{t("stockColumn")}</th>
              <th className="px-4 py-3 text-start">{t("statusColumn")}</th>
              <th className="px-4 py-3 text-end">{t("actionsColumn")}</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {products.map((product) => {
              const thumbnail = product.images[0];
              const counts = sizeColourCounts(product);
              const selected = selectedIds.has(product.id);
              return (
                <tr key={product.id} className={selected ? "bg-primary/5" : "hover:bg-muted/50"}>
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={selected}
                      onChange={() => toggleOne(product.id)}
                      aria-label={t("selectProduct", { title: product.displayTitle })}
                    />
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-3">
                      <div className="bg-muted flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg">
                        {thumbnail ? (
                          <Image
                            src={thumbnail.url}
                            alt={thumbnail.altText ?? product.displayTitle}
                            width={56}
                            height={56}
                            className="size-14 object-cover"
                          />
                        ) : (
                          <ImageIcon className="text-muted-foreground size-5" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          className="font-semibold hover:underline"
                        >
                          {product.displayTitle}
                        </Link>
                        <p className="text-muted-foreground text-sm">
                          {product.brandName && (
                            <span dir="ltr" className="font-semibold uppercase">
                              {product.brandName}
                            </span>
                          )}
                          {product.brandName && " · "}
                          {t("sizesCount", { count: counts.sizes })} ·{" "}
                          {t("coloursCount", { count: counts.colours })}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="text-muted-foreground px-4 py-3">{product.categoryTitle ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <ProductPrice product={product} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StockCell product={product} />
                  </td>
                  <td className="px-4 py-3">
                    <ProductStatusBadge
                      status={product.status}
                      label={statusLabel[product.status]}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <ProductStatusToggle productId={product.id} status={product.status} />
                      <ProductRowMenu
                        productId={product.id}
                        productTitle={product.displayTitle}
                        productSlug={product.slug}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {products.length === 0 && (
          <p className="text-muted-foreground px-4 py-10 text-center">{t("noProductsMatch")}</p>
        )}
      </div>
    </div>
  );
}
