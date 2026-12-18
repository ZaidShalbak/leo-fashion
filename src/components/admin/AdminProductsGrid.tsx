"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ImageIcon } from "lucide-react";

import { ProductStatusBadge } from "@/components/admin/ProductStatusBadge";
import { ProductPrice, StockCell } from "@/components/admin/AdminProductsTable";
import { ProductStatusToggle } from "@/components/admin/ProductStatusToggle";
import { ProductRowMenu } from "@/components/admin/ProductRowMenu";
import { AdminProductsBulkBar } from "@/components/admin/AdminProductsBulkBar";
import { useProductSelection } from "@/hooks/useProductSelection";
import type { ProductRow } from "@/components/admin/adminProductRow";


/**
 * Card-grid alternative to AdminProductsTable — same data, same
 * selection/bulk-action behavior (via useProductSelection/
 * AdminProductsBulkBar), just laid out as photo-forward cards instead of
 * table rows. See AdminProductsViewToggle for how a caller switches
 * between the two.
 */
export function AdminProductsGrid({ products }: { products: ProductRow[] }) {
  const t = useTranslations("AdminProducts");
  const { selectedIds, toggleOne, clear } = useProductSelection(products.map((p) => p.id));
  const statusLabel: Record<ProductRow["status"], string> = {
    draft: t("statusDraft"),
    active: t("statusActive"),
    archived: t("statusArchived"),
  };

  return (
    <div className="space-y-3">
      <AdminProductsBulkBar selectedIds={selectedIds} onCleared={clear} />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => {
          const thumbnail = product.images[0];
          return (
            <div key={product.id} className="border-border rounded-xl border bg-white p-3">
              <div className="mb-3 flex items-start justify-between gap-2">
                <input
                  type="checkbox"
                  checked={selectedIds.has(product.id)}
                  onChange={() => toggleOne(product.id)}
                  aria-label={t("selectProduct", { title: product.displayTitle })}
                />
                <ProductStatusBadge status={product.status} label={statusLabel[product.status]} />
              </div>
              <div className="bg-muted mb-3 flex aspect-square items-center justify-center overflow-hidden rounded-md">
                {thumbnail ? (
                  <Image
                    src={thumbnail.url}
                    alt={thumbnail.altText ?? product.displayTitle}
                    width={200}
                    height={200}
                    className="size-full object-cover"
                  />
                ) : (
                  <ImageIcon className="text-muted-foreground size-8" aria-hidden="true" />
                )}
              </div>
              <Link
                href={`/admin/products/${product.id}/edit`}
                className="line-clamp-1 font-semibold hover:underline"
              >
                {product.displayTitle}
              </Link>
              {product.brandName && (
                <p dir="ltr" className="text-muted-foreground text-start text-xs font-semibold uppercase">
                  {product.brandName}
                </p>
              )}
              <div className="mt-1.5 flex flex-col gap-1">
                <ProductPrice product={product} />
                <StockCell product={product} />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <ProductStatusToggle productId={product.id} status={product.status} />
                <ProductRowMenu
                  productId={product.id}
                  productTitle={product.displayTitle}
                  productSlug={product.slug}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
