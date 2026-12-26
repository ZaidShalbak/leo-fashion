import type { Metadata } from "next";
import type { Prisma, ProductStatus } from "@prisma/client";
import { PlusIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import { AdminProductsTable } from "@/components/admin/AdminProductsTable";
import { AdminProductsGrid } from "@/components/admin/AdminProductsGrid";
import { AdminProductsViewToggle } from "@/components/admin/AdminProductsViewToggle";
import { AdminProductFilters } from "@/components/admin/AdminProductFilters";
import type { ProductRow } from "@/components/admin/adminProductRow";
import { Pagination } from "@/components/storefront/Pagination";
import { localize } from "@/lib/localizedContent";
import { normalizeBarcode } from "@/lib/barcode";
import { getBestSaleForProduct, applySalePercent } from "@/lib/sales";

const PAGE_SIZE = 25;
const STATUSES = new Set<ProductStatus>(["draft", "active", "archived"]);

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/products">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminProducts" });
  return { title: t("metaTitleList") };
}

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function AdminProductsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/products">) {
  const { locale } = await params;
  const sp = await searchParams;
  const view = one(sp.view) === "grid" ? "grid" : "table";
  const q = one(sp.q);
  const brandId = one(sp.brand);
  const categoryId = one(sp.category);
  const statusParam = one(sp.status);
  const status = STATUSES.has(statusParam as ProductStatus)
    ? (statusParam as ProductStatus)
    : undefined;
  const t = await getTranslations("AdminProducts");

  // Search matches the name (either language), a SKU, or a scanned barcode.
  const barcode = q ? normalizeBarcode(q) : "";
  const where: Prisma.ProductWhereInput = {
    ...(status ? { status } : {}),
    ...(brandId ? { brandId } : {}),
    ...(categoryId ? { collections: { some: { collectionId: categoryId } } } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { titleAr: { contains: q, mode: "insensitive" } },
            { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
            ...(barcode
              ? [
                  { variants: { some: { barcode } } },
                  { variants: { some: { extraBarcodes: { some: { barcode } } } } },
                ]
              : []),
          ],
        }
      : {}),
  };

  // No caching: an admin needs to see their own changes instantly. The
  // count comes first so an out-of-range ?page= is clamped, not empty.
  const [matchingCount, statusCounts, brands, collections, sales] = await Promise.all([
    db.product.count({ where }),
    db.product.groupBy({ by: ["status"], _count: { _all: true } }),
    db.brand.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.collection.findMany({
      orderBy: { title: "asc" },
      select: { id: true, title: true, titleAr: true },
    }),
    db.sale.findMany({ where: { isActive: true } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(matchingCount / PAGE_SIZE));
  const requestedPage = Number(one(sp.page) || "1");
  const currentPage = Math.min(
    Math.max(1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1),
    totalPages
  );

  const products = await db.product.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      brand: { select: { name: true } },
      collections: { include: { collection: { select: { title: true, titleAr: true } } } },
      variants: { select: { id: true, size: true, color: true, inventoryQuantity: true } },
      images: { orderBy: { position: "asc" }, take: 1, select: { url: true, altText: true } },
    },
    skip: (currentPage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  const now = new Date();
  const rows: ProductRow[] = products.map((product) => {
    const sale = getBestSaleForProduct(
      sales,
      { brandId: product.brandId, collectionIds: product.collections.map((c) => c.collectionId) },
      now
    );
    const firstCategory = product.collections[0]?.collection;
    return {
      id: product.id,
      title: product.title,
      slug: product.slug,
      status: product.status,
      basePriceCents: product.basePriceCents,
      displayTitle: localize(product.title, product.titleAr, locale),
      brandName: product.brand?.name ?? null,
      categoryTitle: firstCategory
        ? localize(firstCategory.title, firstCategory.titleAr, locale)
        : null,
      salePriceCents: sale ? applySalePercent(product.basePriceCents, sale.percentOff) : null,
      variants: product.variants,
      images: product.images,
    };
  });

  const countOf = (s: ProductStatus) =>
    statusCounts.find((c) => c.status === s)?._count._all ?? 0;
  const total = statusCounts.reduce((sum, c) => sum + c._count._all, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("heading")}</h1>
          <p className="text-muted-foreground mt-1">
            {t("countsSummary", {
              total,
              active: countOf("active"),
              draft: countOf("draft"),
            })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <AdminProductsViewToggle view={view} />
          <Link
            href="/admin/products/new"
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-10 items-center gap-2 rounded-lg px-4 font-semibold transition"
          >
            <PlusIcon className="size-[1.125rem]" aria-hidden="true" />
            {t("newProduct")}
          </Link>
        </div>
      </div>

      <AdminProductFilters
        brands={brands.map((b) => ({ id: b.id, label: b.name }))}
        categories={collections.map((c) => ({ id: c.id, label: localize(c.title, c.titleAr, locale) }))}
      />

      {view === "grid" ? (
        <AdminProductsGrid products={rows} />
      ) : (
        <>
          {/* A wide table doesn't fit a phone: phones get the cards instead. */}
          <div className="hidden md:block">
            <AdminProductsTable products={rows} />
          </div>
          <div className="md:hidden">
            <AdminProductsGrid products={rows} />
          </div>
        </>
      )}

      <Pagination currentPage={currentPage} totalPages={totalPages} />
    </div>
  );
}
