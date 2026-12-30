import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { PICKUP_HOLD_HOURS } from "@/lib/shop";
import { OrderDetail } from "@/components/storefront/OrderDetail";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { OrderStatusControl } from "@/components/admin/OrderStatusControl";
import { MarkOrderViewed } from "@/components/admin/MarkOrderViewed";
import { OrderReturns } from "@/components/admin/OrderReturns";
import { getCreditStatus } from "@/server/credit";
import { receiptLabel } from "@/server/receiptLabel";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/orders/[orderId]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminOrders" });
  return { title: t("detailMetaTitle") };
}

export default async function AdminOrderDetailPage({
  params,
}: PageProps<"/[locale]/admin/orders/[orderId]">) {
  const { orderId, locale } = await params;
  const t = await getTranslations("AdminOrders");

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      user: { select: { email: true, name: true } },
      soldBy: { select: { email: true, name: true } },
      returns: {
        orderBy: { createdAt: "asc" },
        include: { items: true, processedBy: { select: { name: true, email: true } } },
      },
    },
  });

  if (!order) notFound();
  const credit = await getCreditStatus(order.id);

  // Guest checkout means order.user can be null — fall back to the
  // shipping snapshot/guestEmail captured at checkout time, same source
  // an admin would otherwise have to open the shipping address to find.
  const customerName = order.user?.name ?? order.shippingName;
  const customerEmail = order.user?.email ?? order.guestEmail ?? "—";

  return (
    <div className="max-w-6xl">
      <MarkOrderViewed orderId={order.id} alreadyViewed={order.viewedByAdminAt !== null} />
      <p className="text-muted-foreground mb-6 text-sm">
        {order.channel === "in_store" ? (
          <>
            {order.soldBy
              ? t("inStoreLineBy", { name: order.soldBy.name || order.soldBy.email })
              : t("inStoreLine")}{" "}
            <Link
              href={`/pos/receipt/${order.id}`}
              className="text-foreground underline underline-offset-2"
            >
              {t("viewReceipt")}
            </Link>
          </>
        ) : (
          <>
            {t("customerLine", { name: customerName || "—", email: customerEmail })}
            {!order.userId && <span className="ms-1">({t("guestLabel")})</span>}
          </>
        )}
      </p>

      {credit && (
        <div className="mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div>
            <p className="font-bold text-amber-950">{t("creditSaleTitle")}</p>
            <p className="text-sm text-amber-950/80">
              {t("creditSaleText", {
                paid: formatPriceCents(credit.paidCents),
                owed: formatPriceCents(credit.balanceCents),
              })}
            </p>
          </div>
          {credit.balanceCents > 0 && (
            <Link
              href={{ pathname: "/admin/debts", query: { q: receiptLabel(order) } }}
              className="inline-flex min-h-10 items-center rounded-lg bg-amber-800 px-4 font-bold text-white"
            >
              {t("creditRecordPayment")}
            </Link>
          )}
        </div>
      )}

      {order.fulfillment === "pickup" && (
        // Pickup: staff tell the customer on WhatsApp when it's on the
        // counter, then mark it "ready for pickup" below.
        <div className="mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div>
            <p className="font-bold text-emerald-900">{t("pickupOrderTitle")}</p>
            <p className="text-sm text-emerald-900/80">{t("pickupOrderText")}</p>
          </div>
          {order.shippingPhone && order.status !== "delivered" && order.status !== "cancelled" && (
            <a
              href={buildWhatsAppUrl(
                order.shippingPhone,
                t("pickupReadyMessage", {
                  name: order.shippingName,
                  number: order.id.slice(-8).toUpperCase(),
                  hold: PICKUP_HOLD_HOURS,
                })
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#25D366] px-4 font-bold text-white"
            >
              {t("pickupReadyButton")}
            </a>
          )}
        </div>
      )}

      {order.channel === "in_store" ? (
        // Completed at the counter: there's no fulfillment to track.
        <div className="max-w-2xl">
          <OrderDetail order={order} locale={locale as AppLocale} showWhatsAppButton />
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[1fr_260px_300px]">
          <OrderDetail order={order} locale={locale as AppLocale} showWhatsAppButton />
          <OrderStatusTimeline order={order} locale={locale as AppLocale} />
          <OrderStatusControl
            orderId={order.id}
            currentStatus={order.status}
            currentTrackingNumber={order.trackingNumber}
            fulfillment={order.fulfillment}
          />
        </div>
      )}
      <OrderReturns locale={locale} items={order.items} returns={order.returns} />
    </div>
  );
}
