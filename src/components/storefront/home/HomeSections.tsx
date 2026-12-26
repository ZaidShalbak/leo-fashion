import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { MessageCircleIcon, StoreIcon, TruckIcon } from "lucide-react";

import { Link } from "@/i18n/navigation";
import type { ProductCardData } from "@/types/product";
import { PICKUP_READY_HOURS } from "@/lib/shop";
import { ProductCard } from "@/components/storefront/ProductCard";

type CategoryItem = { id: string; handle: string; title: string; imageUrl?: string; imageAlt: string };

/** Round photos you swipe sideways on a phone; larger tiles from `sm` up. */
export async function CategoryStrip({
  categories,
  showSale,
}: {
  categories: CategoryItem[];
  showSale: boolean;
}) {
  const t = await getTranslations("HomePage");
  if (categories.length === 0) return null;
  return (
    <section className="mx-auto max-w-7xl pt-6 sm:px-6 sm:pt-14">
      <h2 className="mb-5 hidden text-2xl font-bold sm:block">{t("shopByCategory")}</h2>
      <div className="flex gap-3.5 overflow-x-auto px-4 [scrollbar-width:none] sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/collections/${category.handle}`}
            className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center text-[13px] font-medium sm:w-auto sm:items-stretch sm:text-start sm:text-base sm:font-bold"
          >
            <span className="bg-sand relative size-[72px] overflow-hidden rounded-full sm:aspect-[4/5] sm:size-auto sm:rounded-none">
              {category.imageUrl && (
                <Image
                  src={category.imageUrl}
                  alt={category.imageAlt}
                  fill
                  sizes="(min-width: 640px) 25vw, 72px"
                  className="object-cover"
                />
              )}
            </span>
            <span className="line-clamp-2">{category.title}</span>
          </Link>
        ))}
        {showSale && (
          <Link
            href="/sale"
            className="text-sale flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center text-[13px] font-bold sm:hidden"
          >
            <span className="bg-sale flex size-[72px] items-center justify-center rounded-full text-lg font-extrabold text-white">
              %
            </span>
            {t("sale")}
          </Link>
        )}
      </div>
    </section>
  );
}

export async function PickupBanner() {
  const t = await getTranslations("HomePage");
  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-12">
      <div className="border-border flex items-center gap-4 border bg-white p-4 sm:p-6">
        <span className="bg-shop-soft text-shop flex size-12 shrink-0 items-center justify-center rounded-full sm:size-14">
          <StoreIcon className="size-6" aria-hidden="true" />
        </span>
        <div className="flex-1 space-y-0.5">
          <p className="text-[15px] font-bold sm:text-xl">{t("pickupTitle")}</p>
          <p className="text-muted-foreground text-[13px] sm:text-[15px]">
            {t("pickupText", { hours: PICKUP_READY_HOURS })}
          </p>
        </div>
      </div>
    </section>
  );
}

export async function ProductGridSection({
  title,
  viewAllHref,
  products,
  cartQuantityByVariant,
  wishlistedProductIds,
}: {
  title: string;
  viewAllHref?: string;
  products: ProductCardData[];
  cartQuantityByVariant: Record<string, number>;
  wishlistedProductIds: ReadonlySet<string>;
}) {
  const t = await getTranslations("HomePage");
  if (products.length === 0) return null;
  const wishlisted = wishlistedProductIds;
  return (
    <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-14">
      <div className="mb-4 flex items-baseline justify-between sm:mb-5">
        <h2 className="text-xl font-bold sm:text-2xl">{title}</h2>
        {viewAllHref && (
          <Link href={viewAllHref} className="text-sm underline underline-offset-4 sm:text-[15px]">
            {t("viewAll")}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-9 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            cartQuantityByVariant={cartQuantityByVariant}
            isWishlisted={wishlisted.has(product.id)}
          />
        ))}
      </div>
    </section>
  );
}

/** Brand-coloured block pointing at /sale, shown only while a sale is live. */
export async function SalePromoBand({ percentOff }: { percentOff: number }) {
  const t = await getTranslations("HomePage");
  return (
    <section className="mx-auto max-w-7xl pt-8 sm:px-6 sm:pt-14">
      <Link href="/sale" className="bg-brand block px-6 py-10 text-white sm:px-12 sm:py-14">
        <p className="text-sm text-white/80 sm:text-base">{t("saleKicker")}</p>
        <p className="mt-2 text-3xl leading-tight font-extrabold sm:text-5xl">{t("saleTitle", { percent: percentOff })}</p>
        <span className="text-foreground mt-6 inline-block bg-white px-7 py-3 text-sm font-bold sm:text-base">
          {t("saleCta")}
        </span>
      </Link>
    </section>
  );
}

type BrandItem = { id: string; slug: string; name: string; logoUrl: string | null };

export async function BrandLogos({ brands }: { brands: BrandItem[] }) {
  const t = await getTranslations("HomePage");
  if (brands.length === 0) return null;
  return (
    <section className="mx-auto max-w-7xl pt-8 sm:px-6 sm:pt-14">
      <div className="mb-4 flex items-baseline justify-between px-4 sm:mb-5 sm:px-0">
        <h2 className="text-xl font-bold sm:text-2xl">{t("shopByBrand")}</h2>
        <Link href="/brands" className="text-sm underline underline-offset-4 sm:text-[15px]">
          {t("allBrands")}
        </Link>
      </div>
      <div className="flex gap-2.5 overflow-x-auto px-4 [scrollbar-width:none] sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0">
        {brands.map((brand) => (
          <Link
            key={brand.id}
            href={`/brands/${brand.slug}`}
            className="border-border flex h-[72px] w-[130px] shrink-0 items-center justify-center border bg-white px-4 transition hover:shadow-sm sm:h-28 sm:w-auto"
          >
            {brand.logoUrl ? (
              <span className="relative h-8 w-full sm:h-12">
                {/* Logos are admin-entered URLs on any host, which next.config remotePatterns can't list, so unoptimized. */}
                <Image src={brand.logoUrl} alt={brand.name} fill sizes="200px" className="object-contain" unoptimized />
              </span>
            ) : (
              <span className="text-sm font-bold">{brand.name}</span>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

export async function TrustRow({ pickupEnabled, whatsApp }: { pickupEnabled: boolean; whatsApp: string }) {
  const t = await getTranslations("HomePage");
  const items = [
    { Icon: TruckIcon, title: t("trustDeliveryTitle"), text: t("trustDeliveryText") },
    ...(pickupEnabled ? [{ Icon: StoreIcon, title: t("trustPickupTitle"), text: t("trustPickupText") }] : []),
  ];
  return (
    <section className="mx-auto grid max-w-7xl gap-3 px-4 py-10 sm:grid-cols-3 sm:gap-4 sm:px-6 sm:py-14">
      {items.map(({ Icon, title, text }) => (
        <div key={title} className="flex gap-3 bg-white p-5">
          <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">{title}</p>
            <p className="text-muted-foreground text-sm">{text}</p>
          </div>
        </div>
      ))}
      <a
        href={`https://wa.me/${whatsApp}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex gap-3 bg-white p-5 transition hover:shadow-sm"
      >
        <MessageCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">{t("trustWhatsAppTitle")}</p>
          <p className="text-muted-foreground text-sm">{t("trustWhatsAppText")}</p>
        </div>
      </a>
    </section>
  );
}
