import type { Metadata } from "next";
import { orderStatusLabels } from "@/lib/orderStatusLabels";
import type { OrderStatus } from "@prisma/client";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { OrderStatusBadge } from "@/components/storefront/OrderStatusBadge";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { OrderStatusFilter } from "@/components/admin/OrderStatusFilter";
import { calculateTotalCents } from "@/lib/cart-totals";
import { SHOP_TIME_ZONE } from "@/lib/businessDay";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/orders">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminOrders" });
  return { title: t("metaTitle") };
}

const VALID_STATUSES = new Set(["pending", "processing", "shipped", "delivered", "cancelled"]);

export default async function AdminOrdersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/orders">) {
  const { locale } = await params;
  const t = await getTranslations("AdminOrders");
  const tStatus = await getTranslations("OrderStatus");
  const statusLabels = {
    pending: tStatus("pending"),
    processing: tStatus("processing"),
    shipped: tStatus("shipped"),
    delivered: tStatus("delivered"),
    cancelled: tStatus("cancelled"),
  };
  const pickupStatusLabels = orderStatusLabels((key) => tStatus(key), "pickup");
  const { status: statusParam, channel: channelParam } = await searchParams;
  const channel =
    channelParam === "in_store" || channelParam === "online" || channelParam === "pickup"
      ? channelParam
      : undefined;
  const status = Array.isArray(statusParam) ? statusParam[0] : statusParam;
  const statusFilter = status && VALID_STATUSES.has(status) ? (status as OrderStatus) : undefined;

  const orders = await db.order.findMany({
    where: {
      ...(statusFilter ? { status: statusFilter } : {}),
      // "pickup" is an online order collected from the shop.
      ...(channel === "pickup" ? { fulfillment: "pickup" as const } : channel ? { channel } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { email: true, name: true } }, items: true },
  });
  const intlLocale = locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat(intlLocale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: SHOP_TIME_ZONE,
    }).format(date);
  const customerOf = (order: (typeof orders)[number]) =>
    order.user?.name ??
    order.user?.email ??
    (order.shippingName || (order.channel === "in_store" ? t("walkInCustomer") : "—"));
  const totalOf = (order: (typeof orders)[number]) =>
    calculateTotalCents(order.subtotalCents, order.discountCents, order.deliveryFeeCents ?? 0);

  // shippingPhone (not the user account's own phone — there isn't one) is
  // what the customer actually gave for this specific order, so it's read
  // straight off each order row below rather than joined from User.

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("heading")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="bg-muted flex gap-1 rounded-lg p-1 text-sm" aria-label={t("channelFilter")}>
            {([undefined, "online", "pickup", "in_store"] as const).map((value) => (
              <Link
                key={value ?? "all"}
                href={{
                  pathname: "/admin/orders",
                  query: {
                    ...(status ? { status } : {}),
                    ...(value ? { channel: value } : {}),
                  },
                }}
                aria-current={channel === value ? "page" : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 font-semibold transition ${
                  channel === value
                    ? "text-foreground bg-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {value === "online"
                  ? t("channelOnline")
                  : value === "pickup"
                    ? t("channelPickup")
                    : value === "in_store"
                    ? t("channelInStore")
                    : t("channelAll")}
              </Link>
            ))}
          </nav>
          <OrderStatusFilter />
        </div>
      </div>

      {/* Phones: one card per order instead of a table that overflows. */}
      <ul className="space-y-3 sm:hidden">
        {orders.map((order) => (
          <li key={order.id}>
            <Link
              href={`/admin/orders/${order.id}`}
              className={`border-border block rounded-xl border p-4 ${
                order.viewedByAdminAt === null ? "border-blue-200 bg-blue-50/60" : "bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{customerOf(order)}</p>
                  <p className="text-muted-foreground text-sm">
                    <span dir="ltr">#{order.id.slice(-8).toUpperCase()}</span>
                    {" · "}
                    {formatDate(order.createdAt)}
                  </p>
                </div>
                <OrderStatusBadge
                  status={order.status}
                  labels={order.fulfillment === "pickup" ? pickupStatusLabels : statusLabels}
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-muted-foreground text-sm">
                  {order.channel === "in_store"
                    ? `${t("inStoreBadge")}${
                        order.paymentMethod
                          ? ` · ${order.paymentMethod === "credit" ? t("paymentCredit") : order.paymentMethod === "card" ? t("paymentCard") : t("paymentCash")}`
                          : ""
                      }`
                    : order.fulfillment === "pickup"
                      ? `${t("pickupBadge")} · ${t("itemCount", { count: order.items.length })}`
                      : t("itemCount", { count: order.items.length })}
                </span>
                <span className="text-lg font-bold" dir="ltr">
                  {formatPriceCents(totalOf(order))}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <Table className="hidden sm:table">
        <TableHeader>
          <TableRow>
            <TableHead>{t("columnOrder")}</TableHead>
            <TableHead>{t("columnCustomer")}</TableHead>
            <TableHead>{t("columnDate")}</TableHead>
            <TableHead>{t("columnItems")}</TableHead>
            <TableHead>{t("columnTotal")}</TableHead>
            <TableHead>{t("columnStatus")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow
              key={order.id}
              className={order.viewedByAdminAt === null ? "bg-blue-50/60" : undefined}
            >
              <TableCell>
                <Link
                  href={`/admin/orders/${order.id}`}
                  dir="ltr"
                  className="text-primary font-semibold hover:underline"
                >
                  #{order.id.slice(-8).toUpperCase()}
                </Link>
                {order.channel === "in_store" && (
                  <Badge variant="secondary" className="ms-2">
                    {t("inStoreBadge")}
                    {order.paymentMethod &&
                      ` · ${order.paymentMethod === "credit" ? t("paymentCredit") : order.paymentMethod === "card" ? t("paymentCard") : t("paymentCash")}`}
                  </Badge>
                )}
                {order.fulfillment === "pickup" && (
                  <Badge className="ms-2 bg-emerald-100 text-emerald-800">{t("pickupBadge")}</Badge>
                )}
                {order.viewedByAdminAt === null && (
                  <Badge variant="destructive" className="ms-2 animate-pulse">
                    {t("newBadge")}
                  </Badge>
                )}
              </TableCell>
              <TableCell>
                <span className="block">
                  {customerOf(order)}
                </span>
                {order.shippingPhone && (
                  // dir="ltr" here is a block-level element, so it also
                  // resets its own text-align to "left" regardless of the
                  // page's real direction (logical alignment resolves
                  // against an element's own dir, not its ancestor's) —
                  // pinning it explicitly by locale is what actually keeps
                  // it under the name above in Arabic.
                  <span
                    className={`text-muted-foreground block text-xs ${locale === "ar" ? "text-right" : "text-left"}`}
                    dir="ltr"
                  >
                    {order.shippingPhone}
                  </span>
                )}
              </TableCell>
              <TableCell>
{formatDate(order.createdAt)}
              </TableCell>
              <TableCell>{order.items.length}</TableCell>
              <TableCell>
                <span dir="ltr">{formatPriceCents(totalOf(order))}</span>
              </TableCell>
              <TableCell>
                <OrderStatusBadge
                  status={order.status}
                  labels={order.fulfillment === "pickup" ? pickupStatusLabels : statusLabels}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {orders.length === 0 && (
        <p className="text-muted-foreground text-sm">{t("noOrdersMatch")}</p>
      )}
    </div>
  );
}
