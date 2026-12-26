import type { Metadata } from "next";
import { orderStatusLabels } from "@/lib/orderStatusLabels";
import type { ComponentType } from "react";
import {
  AlertTriangleIcon,
  ClipboardListIcon,
  PlusIcon,
  ReceiptIcon,
  ScanLineIcon,
  WalletIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { requireStaff } from "@/server/auth";
import { db } from "@/server/db";
import { getDayReport } from "@/server/dayReport";
import { businessDateOf, SHOP_TIME_ZONE } from "@/lib/businessDay";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";
import { calculateTotalCents } from "@/lib/cart-totals";
import { localize } from "@/lib/localizedContent";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { OrderStatusBadge } from "@/components/storefront/OrderStatusBadge";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminHome" });
  return { title: t("metaTitle") };
}

function Money({ cents }: { cents: number }) {
  return <span dir="ltr">{formatPriceCents(cents)}</span>;
}

function StatCard({
  href,
  label,
  value,
  note,
  tone = "neutral",
  Icon,
}: {
  href: string;
  label: string;
  value: React.ReactNode;
  note: React.ReactNode;
  tone?: "neutral" | "attention" | "warning";
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}) {
  const toneClass =
    tone === "attention"
      ? "bg-blue-50 text-blue-800"
      : tone === "warning"
        ? "bg-amber-50 text-amber-800"
        : "bg-muted text-foreground/70";
  return (
    <Link
      href={href}
      className="border-border hover:border-primary/40 flex flex-col gap-3 rounded-xl border bg-white p-5 transition hover:shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground text-sm font-semibold">{label}</span>
        <span className={`flex size-9 items-center justify-center rounded-lg ${toneClass}`}>
          <Icon className="size-[1.125rem]" aria-hidden />
        </span>
      </div>
      <span className="text-3xl font-bold tracking-tight">{value}</span>
      <span className="text-muted-foreground text-sm">{note}</span>
    </Link>
  );
}

/**
 * Admin home ("Today"): what needs attention right now, for admins and
 * staff alike. Everything here is read-only and links to the page where
 * the work is done.
 */
export default async function AdminHomePage({ params }: PageProps<"/[locale]/admin">) {
  const user = await requireStaff();
  const isAdmin = user.role === "admin";
  const { locale } = await params;
  const t = await getTranslations("AdminHome");
  const tStatus = await getTranslations("OrderStatus");
  const statusLabels = {
    pending: tStatus("pending"),
    processing: tStatus("processing"),
    shipped: tStatus("shipped"),
    delivered: tStatus("delivered"),
    cancelled: tStatus("cancelled"),
  };
  const pickupStatusLabels = orderStatusLabels((key) => tStatus(key), "pickup");

  const today = businessDateOf(new Date());
  const lowStockWhere = {
    inventoryQuantity: { lte: LOW_STOCK_THRESHOLD },
    product: { status: { not: "archived" as const } },
  };

  const [report, till, waitingCount, attentionOrders, lowStockCount, lowStock] = await Promise.all([
    getDayReport(today),
    db.tillDay.findUnique({ where: { businessDate: today } }),
    db.order.count({ where: { channel: "online", status: "pending" } }),
    db.order.findMany({
      where: { channel: "online", status: { in: ["pending", "processing"] } },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        status: true,
        createdAt: true,
        viewedByAdminAt: true,
        fulfillment: true,
        shippingName: true,
        subtotalCents: true,
        discountCents: true,
        deliveryFeeCents: true,
        user: { select: { name: true, email: true } },
      },
    }),
    db.productVariant.count({ where: lowStockWhere }),
    db.productVariant.findMany({
      where: lowStockWhere,
      orderBy: [{ inventoryQuantity: "asc" }, { updatedAt: "desc" }],
      take: 6,
      select: {
        id: true,
        size: true,
        color: true,
        inventoryQuantity: true,
        product: { select: { title: true, titleAr: true } },
      },
    }),
  ]);

  const intlLocale = locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const dateLabel = new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${today}T00:00:00Z`));
  const timeLabel = (instant: Date) =>
    new Intl.DateTimeFormat(intlLocale, {
      timeStyle: "short",
      timeZone: SHOP_TIME_ZONE,
    }).format(instant);
  const dayMonthLabel = (instant: Date) =>
    new Intl.DateTimeFormat(intlLocale, {
      day: "numeric",
      month: "short",
      timeZone: SHOP_TIME_ZONE,
    }).format(instant);

  const tillOpen = till !== null && till.closedAt === null;
  const expectedCashCents = till ? till.openingCashCents + report.cashNetCents : 0;
  const firstName = user.name?.trim().split(/\s+/)[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {firstName ? t("greetingName", { name: firstName }) : t("greeting")}
          </h1>
          <p className="text-muted-foreground mt-1">
            {dateLabel}
            {" · "}
            {till === null ? t("tillNotOpened") : tillOpen ? t("tillOpen") : t("tillClosed")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/pos"
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-11 items-center gap-2 rounded-lg px-5 font-semibold transition"
          >
            <ReceiptIcon className="size-[1.125rem]" aria-hidden="true" />
            {t("newSale")}
          </Link>
          {isAdmin && (
            <Link
              href="/admin/products/new"
              className="border-border hover:bg-muted inline-flex min-h-11 items-center gap-2 rounded-lg border bg-white px-5 font-semibold transition"
            >
              <PlusIcon className="size-[1.125rem]" aria-hidden="true" />
              {t("newProduct")}
            </Link>
          )}
          <Link
            href="/admin/scan"
            className="border-border hover:bg-muted inline-flex min-h-11 items-center gap-2 rounded-lg border bg-white px-5 font-semibold transition"
          >
            <ScanLineIcon className="size-[1.125rem]" aria-hidden="true" />
            {t("cameraScan")}
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          href="/admin/orders?channel=online&status=pending"
          label={t("statWaiting")}
          value={waitingCount}
          note={t("statWaitingNote")}
          tone={waitingCount > 0 ? "attention" : "neutral"}
          Icon={ClipboardListIcon}
        />
        <StatCard
          href="/admin/day-report"
          label={t("statShopSales")}
          value={<Money cents={report.inStore.totalCents} />}
          note={t("statShopSalesNote", { count: report.inStore.count })}
          Icon={ReceiptIcon}
        />
        <StatCard
          href="/admin/day-report"
          label={t("statTill")}
          value={till ? <Money cents={tillOpen ? expectedCashCents : (till.countedCashCents ?? 0)} /> : "—"}
          note={
            till === null
              ? t("statTillNotOpenedNote")
              : tillOpen
                ? t("statTillOpenNote")
                : t("statTillClosedNote")
          }
          Icon={WalletIcon}
        />
        <StatCard
          href="/admin/inventory"
          label={t("statLowStock")}
          value={lowStockCount}
          note={t("statLowStockNote", { threshold: LOW_STOCK_THRESHOLD })}
          tone={lowStockCount > 0 ? "warning" : "neutral"}
          Icon={AlertTriangleIcon}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <section className="border-border rounded-xl border">
          <div className="border-border flex items-center justify-between border-b px-5 py-4">
            <h2 className="text-lg font-bold">{t("attentionHeading")}</h2>
            <Link href="/admin/orders?channel=online" className="text-primary text-sm font-semibold">
              {t("allOrders")}
            </Link>
          </div>
          {attentionOrders.length === 0 ? (
            <p className="text-muted-foreground px-5 py-8 text-center">{t("attentionEmpty")}</p>
          ) : (
            <ul className="divide-border divide-y">
              {attentionOrders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className={`hover:bg-muted/60 flex items-center gap-4 px-5 py-3.5 transition ${
                      order.viewedByAdminAt === null ? "bg-blue-50/60" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {order.user?.name ?? order.shippingName ?? order.user?.email ?? "—"}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        <span dir="ltr">#{order.id.slice(-8).toUpperCase()}</span>
                        {" · "}
                        {dayMonthLabel(order.createdAt)} {timeLabel(order.createdAt)}
                      </p>
                    </div>
                    <span className="font-semibold">
                      <Money
                        cents={calculateTotalCents(
                          order.subtotalCents,
                          order.discountCents,
                          order.deliveryFeeCents ?? 0
                        )}
                      />
                    </span>
                    <OrderStatusBadge
                  status={order.status}
                  labels={order.fulfillment === "pickup" ? pickupStatusLabels : statusLabels}
                />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-border rounded-xl border">
          <div className="border-border flex items-center justify-between border-b px-5 py-4">
            <h2 className="text-lg font-bold">{t("lowStockHeading")}</h2>
            <Link href="/admin/inventory" className="text-primary text-sm font-semibold">
              {t("openInventory")}
            </Link>
          </div>
          {lowStock.length === 0 ? (
            <p className="text-muted-foreground px-5 py-8 text-center">{t("lowStockEmpty")}</p>
          ) : (
            <ul className="divide-border divide-y">
              {lowStock.map((variant) => {
                const soldOut = variant.inventoryQuantity <= 0;
                return (
                  <li key={variant.id} className="flex items-center gap-4 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {localize(variant.product.title, variant.product.titleAr, locale)}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        {variant.size} · {variant.color}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${
                        soldOut ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {soldOut
                        ? t("soldOut")
                        : t("onlyLeft", { count: variant.inventoryQuantity })}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
