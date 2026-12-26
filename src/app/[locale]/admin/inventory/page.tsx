import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { ScanLineIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import { LOW_STOCK_THRESHOLD as DEFAULT_THRESHOLD } from "@/lib/inventory";
import { localize } from "@/lib/localizedContent";
import { normalizeBarcode } from "@/lib/barcode";
import { ThresholdControl } from "@/components/admin/ThresholdControl";
import { InventoryTable } from "@/components/admin/InventoryTable";
import { InventorySearch } from "@/components/admin/InventorySearch";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/inventory">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminInventory" });
  return { title: t("metaTitle") };
}

const SHOWS = ["all", "low", "out", "nobarcode"] as const;
type Show = (typeof SHOWS)[number];

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function AdminInventoryPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/inventory">) {
  const { locale } = await params;
  const t = await getTranslations("AdminInventory");
  const sp = await searchParams;
  const threshold = (() => {
    const n = parseInt(one(sp.threshold), 10);
    return Number.isFinite(n) && n >= 0 ? n : DEFAULT_THRESHOLD;
  })();
  const showParam = one(sp.show);
  const show: Show = (SHOWS as readonly string[]).includes(showParam) ? (showParam as Show) : "all";
  const q = one(sp.q);

  const filterWhere: Record<Show, Prisma.ProductVariantWhereInput> = {
    all: {},
    low: { inventoryQuantity: { gt: 0, lte: threshold } },
    out: { inventoryQuantity: { lte: 0 } },
    nobarcode: { barcode: null },
  };
  const searchWhere: Prisma.ProductVariantWhereInput = q
    ? {
        OR: [
          { product: { title: { contains: q, mode: "insensitive" } } },
          { product: { titleAr: { contains: q, mode: "insensitive" } } },
          { sku: { contains: q, mode: "insensitive" } },
          { barcode: normalizeBarcode(q) },
          { extraBarcodes: { some: { barcode: normalizeBarcode(q) } } },
        ],
      }
    : {};

  const [variants, ...counts] = await Promise.all([
    db.productVariant.findMany({
      where: { AND: [filterWhere[show], searchWhere] },
      orderBy: [{ inventoryQuantity: "asc" }, { sku: "asc" }],
      include: { product: { select: { title: true, titleAr: true } } },
    }),
    ...SHOWS.map((s) => db.productVariant.count({ where: { AND: [filterWhere[s], searchWhere] } })),
  ]);

  const tabLabel: Record<Show, string> = {
    all: t("filterAll"),
    low: t("filterLow"),
    out: t("filterOut"),
    nobarcode: t("filterNoBarcode"),
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("heading")}</h1>
          <p className="text-muted-foreground mt-1">{t("subheading")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ThresholdControl defaultThreshold={DEFAULT_THRESHOLD} />
          <Link
            href="/admin/scan"
            className="border-border hover:bg-muted inline-flex min-h-10 items-center gap-2 rounded-lg border bg-white px-4 font-semibold"
          >
            <ScanLineIcon className="size-4" aria-hidden="true" />
            {t("startCameraCount")}
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <nav className="bg-muted flex flex-wrap gap-1 rounded-lg p-1 text-sm" aria-label={t("filterLabel")}>
          {SHOWS.map((s, i) => (
            <Link
              key={s}
              href={{
                pathname: "/admin/inventory",
                query: {
                  ...(s !== "all" ? { show: s } : {}),
                  ...(q ? { q } : {}),
                  ...(one(sp.threshold) ? { threshold: one(sp.threshold) } : {}),
                },
              }}
              aria-current={show === s ? "page" : undefined}
              className={`flex min-h-9 items-center rounded-md px-3 font-semibold transition ${
                show === s
                  ? "text-foreground bg-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tabLabel[s]} · {counts[i]}
            </Link>
          ))}
        </nav>
        <InventorySearch />
      </div>

      <InventoryTable
        threshold={threshold}
        rows={variants.map((v) => ({
          id: v.id,
          productTitle: localize(v.product.title, v.product.titleAr, locale),
          sku: v.sku,
          size: v.size,
          color: v.color,
          quantity: v.inventoryQuantity,
        }))}
      />
    </div>
  );
}
