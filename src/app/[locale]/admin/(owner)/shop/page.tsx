import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireAdmin } from "@/server/auth";
import { getStoreSettings } from "@/server/settings";
import { ShopSettingsForm } from "@/components/admin/ShopSettingsForm";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/shop">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminShop" });
  return { title: t("heading") };
}

/** The shop's address, hours, WhatsApp number, map link, and whether
 * customers can choose pickup at checkout. Shown across the storefront. */
export default async function AdminShopPage() {
  await requireAdmin();
  const t = await getTranslations("AdminShop");
  const settings = await getStoreSettings();

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground mt-1">{t("intro")}</p>
      </div>
      <ShopSettingsForm
        initial={{
          pickupEnabled: settings.pickupEnabled,
          shopAddress: settings.shopOverrides.address ?? "",
          shopHours: settings.shopOverrides.hours ?? "",
          shopWhatsApp: settings.shopOverrides.whatsApp ?? "",
          shopMapsUrl: settings.shopOverrides.mapsUrl ?? "",
          receiptNote: settings.receiptNote ?? "",
        }}
        defaults={{
          shopAddress: settings.shop.address,
          shopWhatsApp: settings.shop.whatsApp,
        }}
      />
    </div>
  );
}
