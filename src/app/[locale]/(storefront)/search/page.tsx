import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import type { AppLocale } from "@/i18n/routing";
import { SearchBox } from "@/components/storefront/SearchBox";
import { ShopDirectory } from "@/components/storefront/ShopDirectory";

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ShopDirectory" });
  return { title: t("searchTitle") };
}

/**
 * The phone "Search" tab: the search field opens focused, results appear
 * in the page as you type, and categories and brands sit underneath for
 * browsing.
 */
export default async function SearchPage() {
  const t = await getTranslations("ShopDirectory");
  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:py-10">
      <h1 className="sr-only">{t("searchTitle")}</h1>
      <SearchBox alwaysOpen inline autoFocus />
      <div className="mt-8">
        <ShopDirectory compact />
      </div>
    </div>
  );
}
