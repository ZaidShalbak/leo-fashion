"use client";

import { useTranslations } from "next-intl";
import { RefreshCwIcon, StoreIcon, TruckIcon } from "lucide-react";

import { PICKUP_HOLD_HOURS, PICKUP_READY_HOURS, whatsAppLink } from "@/lib/shop";
import { WhatsAppIcon } from "./WhatsAppButton";

/**
 * Under the add-to-cart button: how the customer gets the item (pickup in
 * Jenin / delivery), the exchange promise, and a WhatsApp button that
 * opens a chat with the product's name and link already written.
 */
export function ProductServiceInfo({
  productTitle,
  pickupEnabled,
  whatsApp,
}: {
  productTitle: string;
  pickupEnabled: boolean;
  whatsApp: string;
}) {
  const t = useTranslations("ProductService");

  const rows = [
    ...(pickupEnabled
      ? [
          {
            Icon: StoreIcon,
            tone: "text-shop",
            title: t("pickupTitle"),
            text: t("pickupText", { ready: PICKUP_READY_HOURS, hold: PICKUP_HOLD_HOURS }),
          },
        ]
      : []),
    { Icon: TruckIcon, tone: "", title: t("deliveryTitle"), text: t("deliveryText") },
    { Icon: RefreshCwIcon, tone: "", title: t("exchangeTitle"), text: t("exchangeText") },
  ];

  function askOnWhatsApp() {
    const text = t("whatsAppMessage", { title: productTitle, url: window.location.href });
    window.open(whatsAppLink(whatsApp, text), "_blank", "noopener,noreferrer");
  }

  return (
    <div className="space-y-4">
      <ul className="border-border divide-border divide-y border bg-white">
        {rows.map(({ Icon, tone, title, text }) => (
          <li key={title} className="flex gap-3 p-4">
            <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-hidden="true" />
            <div>
              <p className={`text-sm font-bold ${tone}`}>{title}</p>
              <p className="text-muted-foreground text-[13px]">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={askOnWhatsApp}
        className="border-border flex h-12 w-full items-center justify-center gap-2 border bg-white text-[15px] font-bold transition hover:border-[#25D366]"
      >
        <WhatsAppIcon className="size-5 text-[#25D366]" />
        {t("askOnWhatsApp")}
      </button>
    </div>
  );
}
