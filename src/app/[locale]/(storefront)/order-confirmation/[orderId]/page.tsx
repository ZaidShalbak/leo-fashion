import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { getCurrentUser } from "@/server/auth";
import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { OrderDetail } from "@/components/storefront/OrderDetail";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { SignUpForm } from "@/components/storefront/SignUpForm";
import { Button } from "@/components/ui/button";
import { getStoreSettings } from "@/server/settings";
import { PICKUP_HOLD_HOURS, PICKUP_READY_HOURS, whatsAppLink } from "@/lib/shop";
import { WhatsAppIcon } from "@/components/storefront/WhatsAppButton";
import { CheckIcon, MapPinIcon } from "lucide-react";

type Props = {
  params: Promise<{ orderId: string; locale: AppLocale }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "OrderConfirmation" });
  return { title: t("metaTitle") };
}

export default async function OrderConfirmationPage({ params }: Props) {
  const { orderId, locale } = await params;
  // Guest checkout means this page can no longer flatly requireUser — a
  // guest who just checked out has no session to require. Signed-in-owned
  // orders still need the matching session; a guest order (userId null)
  // has none to match against, so the unguessable cuid order id is what
  // actually protects it — same posture Stripe/Shopify checkout
  // confirmation links use.
  const user = await getCurrentUser();
  const t = await getTranslations("OrderConfirmation");

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order || (order.userId && order.userId !== user?.id)) notFound();
  const isPickup = order.fulfillment === "pickup";
  const shop = isPickup ? (await getStoreSettings()).shop : null;
  const orderNumber = order.id.slice(-8).toUpperCase();
  const steps = [t("stepReceived"), t("stepPreparing"), t("stepReady")];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8 text-center">
        <span className="bg-shop-soft text-shop mx-auto mb-4 flex size-14 items-center justify-center rounded-full">
          <CheckIcon className="size-7" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{isPickup ? t("pickupHeading") : t("heading")}</h1>
        <p className="text-muted-foreground mx-auto mt-2 max-w-lg text-[15px]">
          {isPickup ? t("pickupSubheading", { ready: PICKUP_READY_HOURS, hold: PICKUP_HOLD_HOURS }) : t("subheading")}
        </p>
      </div>

      {isPickup && shop && (
        <div className="mx-auto mb-10 max-w-xl space-y-5 border bg-white p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <span className="text-muted-foreground text-sm">{t("orderNumberLabel")}</span>
            <span dir="ltr" className="text-xl font-extrabold tracking-wider">
              #{orderNumber}
            </span>
          </div>
          <ol className="grid grid-cols-3 gap-2 text-center text-xs sm:text-sm">
            {steps.map((step, index) => (
              <li key={step} className="space-y-1.5">
                <span className={`block h-1.5 ${index === 0 ? "bg-shop" : "bg-border"}`} />
                <span className={index === 0 ? "text-shop font-bold" : "text-muted-foreground"}>{step}</span>
              </li>
            ))}
          </ol>
          <div className="bg-sand space-y-1 p-4 text-sm">
            <p className="flex items-center gap-1.5 font-bold">
              <MapPinIcon className="size-4" aria-hidden="true" />
              {t("shopHeading")}
            </p>
            <p dir="auto">{shop.address}</p>
            {shop.hours && <p dir="auto" className="text-muted-foreground">{shop.hours}</p>}
            <p className="text-muted-foreground">{t("bringOrderNumber")}</p>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <a
              href={shop.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-foreground flex h-12 items-center justify-center gap-2 text-[15px] font-bold text-white"
            >
              <MapPinIcon className="size-4" aria-hidden="true" />
              {t("directions")}
            </a>
            <a
              href={whatsAppLink(shop.whatsApp, t("whatsAppAboutOrder", { number: orderNumber }))}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-12 items-center justify-center gap-2 border bg-white text-[15px] font-bold"
            >
              <WhatsAppIcon className="size-5 text-[#25D366]" />
              {t("whatsAppShop")}
            </a>
          </div>
        </div>
      )}

      <div className="grid gap-10 md:grid-cols-[1fr_260px]">
        <OrderDetail order={order} locale={locale} />
        <OrderStatusTimeline order={order} locale={locale} />
      </div>

      {!order.userId && (
        <div className="border-border mx-auto mt-10 max-w-md rounded-lg border p-6">
          <h2 className="font-medium">{t("saveOrderHeading")}</h2>
          <p className="text-muted-foreground mt-1 mb-4 text-sm">{t("saveOrderSubtext")}</p>
          <SignUpForm
            redirectTo={`/order-confirmation/${orderId}`}
            defaultName={order.shippingName}
            defaultEmail={order.guestEmail ?? undefined}
            defaultPhone={order.shippingPhone ?? undefined}
            claimOrderId={order.id}
          />
        </div>
      )}

      <div className="mt-8 flex justify-center gap-3">
        <Button asChild variant="outline">
          <Link href="/">{t("continueShopping")}</Link>
        </Button>
        {user && (
          <Button asChild>
            <Link href="/account">{t("viewMyOrders")}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
