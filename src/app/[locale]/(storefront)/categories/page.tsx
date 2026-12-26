import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import type { AppLocale } from "@/i18n/routing";
import { ShopDirectory } from "@/components/storefront/ShopDirectory";

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ShopDirectory" });
  return { title: t("title") };
}

/** The phone "Shop" tab: every category and brand on one screen. */
export default async function CategoriesPage() {
  const t = await getTranslations("ShopDirectory");
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <h1 className="mb-6 text-2xl font-extrabold">{t("title")}</h1>
      <ShopDirectory />
    </div>
  );
}
