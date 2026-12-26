import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/localizedContent";
import { getBrandsWithActiveCountCached, getCollectionsWithLeadImageCached } from "@/server/queries";
import { getStoreSettings } from "@/server/settings";

/**
 * Category tiles and brand logos, shared by the phone "Shop" tab
 * (/categories) and the search page before anything is typed.
 */
export async function ShopDirectory({ compact = false }: { compact?: boolean }) {
  const t = await getTranslations("ShopDirectory");
  const locale = await getLocale();
  const [collections, brands, settings] = await Promise.all([
    getCollectionsWithLeadImageCached(),
    getBrandsWithActiveCountCached(),
    getStoreSettings(),
  ]);

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-lg font-bold">{t("categories")}</h2>
        <div className={`grid gap-2.5 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"}`}>
          {collections.map((collection) => {
            const image = collection.products[0]?.product.images[0];
            const title = localize(collection.title, collection.titleAr, locale);
            return (
              <Link
                key={collection.id}
                href={`/collections/${collection.handle}`}
                className="bg-card flex h-[72px] items-center gap-3 p-2.5 text-[15px] font-bold transition hover:shadow-sm"
              >
                <span className="bg-sand relative size-[52px] shrink-0 overflow-hidden">
                  {image && <Image src={image.url} alt="" fill sizes="52px" className="object-cover" />}
                </span>
                {title}
              </Link>
            );
          })}
          {settings.salesPageVisible && (
            <Link
              href="/sale"
              className="bg-card text-sale flex h-[72px] items-center gap-3 p-2.5 text-[15px] font-bold transition hover:shadow-sm"
            >
              <span className="bg-sale flex size-[52px] shrink-0 items-center justify-center text-lg font-extrabold text-white">
                %
              </span>
              {t("sale")}
            </Link>
          )}
        </div>
      </section>

      {brands.length > 0 && (
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold">{t("brands")}</h2>
            <Link href="/brands" className="text-sm underline underline-offset-4">
              {t("allBrands")}
            </Link>
          </div>
          <div className={`grid gap-2.5 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"}`}>
            {brands.map((brand) => {
              const name = localize(brand.name, brand.nameAr, locale);
              return (
                <Link
                  key={brand.id}
                  href={`/brands/${brand.slug}`}
                  className="border-border bg-card flex h-16 items-center justify-center border px-4 transition hover:shadow-sm"
                >
                  {brand.logoUrl ? (
                    <span className="relative h-8 w-full">
                      {/* Logos are admin-entered URLs on any host, which next.config remotePatterns can't list, so unoptimized. */}
                      <Image src={brand.logoUrl} alt={name} fill sizes="160px" className="object-contain" unoptimized />
                    </span>
                  ) : (
                    <span className="text-sm font-bold">{name}</span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
