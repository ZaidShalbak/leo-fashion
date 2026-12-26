import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";

import type { User } from "@prisma/client";

import { db } from "@/server/db";
import { getCurrentUser, isStaffOrAdmin } from "@/server/auth";
import { getStoreSettings } from "@/server/settings";
import { getBrandsWithActiveCountCached, getCollectionsWithLeadImageCached } from "@/server/queries";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/localizedContent";
import { CartIconLink } from "@/components/storefront/CartIconLink";
import { WishlistIconLink } from "@/components/storefront/WishlistIconLink";
import { UserMenu } from "@/components/storefront/UserMenu";
import { MobileNav } from "@/components/storefront/MobileNav";
import { LanguageSwitcher } from "@/components/storefront/LanguageSwitcher";
import { SocialLinks } from "@/components/storefront/SocialLinks";
import { SearchBox } from "@/components/storefront/SearchBox";
import { LeoFashionLogo } from "@/components/storefront/Logo";
import { WhatsAppButton } from "@/components/storefront/WhatsAppButton";
import { ConfirmDialogProvider } from "@/components/providers/ConfirmDialogProvider";
import { NavMegaMenu } from "@/components/storefront/NavMegaMenu";
import { CategoriesMenuGrid, type CategoryMenuItem } from "@/components/storefront/CategoriesMenuGrid";
import { BrandsMenuGrid, type BrandMenuItem } from "@/components/storefront/BrandsMenuGrid";
import { StoreLocationCard } from "@/components/storefront/StoreLocationCard";
import { BottomTabBar } from "@/components/storefront/BottomTabBar";
import { MobileHeaderSearch } from "@/components/storefront/MobileHeaderSearch";

/** Takes the already-resolved user rather than calling getCurrentUser()
 * itself — that call is real work (a Supabase Auth check plus a DB
 * lookup), and this used to run it a second time on every single
 * storefront page load, duplicating the one StorefrontLayout already
 * does below. */
async function getCartItemCount(user: User | null): Promise<number> {
  if (user) {
    const cart = await db.cart.findUnique({
      where: { userId: user.id },
      include: { items: true },
    });
    return cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  }

  const cookieStore = await cookies();
  const guestToken = cookieStore.get("cart_token")?.value;
  if (!guestToken) return 0;

  const cart = await db.cart.findUnique({
    where: { guestToken },
    include: { items: true },
  });
  return cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

/** Only ever queried for a signed-in user — a guest has no wishlist (see
 * wishlist.ts), so callers check `user` first rather than this returning
 * 0 for both "signed out" and "no items" cases. */
async function getWishlistItemCount(userId: string): Promise<number> {
  return db.wishlistItem.count({ where: { userId } });
}

export default async function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = await getTranslations("Nav");
  const tBrands = await getTranslations("BrandsSection");
  const locale = await getLocale();
  // Resolved once, up front, and passed down to every branch below that
  // needs to know who's signed in — see getCartItemCount's comment for
  // why this can't just run inside the Promise.all like the other
  // fetches (they'd each redundantly re-resolve it themselves).
  const user = await getCurrentUser();
  // Both collection/brand queries are cached (60s) and shared with the
  // homepage, which needs the exact same data — see
  // src/server/queries.ts. Sale-percent badges the homepage layers on
  // top are computed separately there, from the (deliberately uncached)
  // live Sale rows; the mega menu itself skips sale badges entirely (see
  // NavMegaMenu/CategoriesMenuGrid). newOrderCount and wishlistItemCount
  // used to run as two sequential awaits after this block — now
  // parallelized alongside everything else, since both only depend on
  // the `user` already resolved above.
  const [collectionsRaw, brandsRaw, cartItemCount, newOrderCount, wishlistItemCount, storeSettings] =
    await Promise.all([
      getCollectionsWithLeadImageCached(),
      getBrandsWithActiveCountCached(),
      getCartItemCount(user),
      // Lets an admin browsing the storefront (not already on /admin)
      // notice there's a new order without babysitting the dashboard —
      // mirrors the admin nav's own badge
      // (src/components/admin/AdminOrdersNavBadge.tsx), same underlying
      // count, just surfaced here too. Only ever queried for an actual
      // admin, never for a plain signed-in customer.
      isStaffOrAdmin(user) ? db.order.count({ where: { viewedByAdminAt: null } }) : Promise.resolve(0),
      user ? getWishlistItemCount(user.id) : Promise.resolve(0),
      // Deliberately not cached (unlike everything else in this
      // Promise.all) — see src/server/settings.ts. Gates the "Sale" nav
      // link below and MobileNav's copy of it.
      getStoreSettings(),
    ]);
  // Localized once here and reused for both the desktop nav below and
  // MobileNav — see src/lib/localizedContent.ts.
  const collections = collectionsRaw.map((collection) => ({
    ...collection,
    title: localize(collection.title, collection.titleAr, locale),
  }));
  const categoryMenuItems: CategoryMenuItem[] = collections.map((collection) => {
    const leadImage = collection.products[0]?.product.images[0];
    return {
      id: collection.id,
      handle: collection.handle,
      title: collection.title,
      imageUrl: leadImage?.url,
      imageAlt: leadImage?.altText ?? collection.title,
    };
  });
  const brandMenuItems: BrandMenuItem[] = brandsRaw.map((brand) => ({
    id: brand.id,
    slug: brand.slug,
    name: localize(brand.name, brand.nameAr, locale),
    logoUrl: brand.logoUrl,
    itemCountLabel: tBrands("itemCount", { count: brand._count.products }),
  }));

  const announcement = storeSettings.pickupEnabled ? t("announcement") : t("announcementNoPickup");

  return (
    <ConfirmDialogProvider>
    {/* pb-16 on phones leaves room for the fixed BottomTabBar. */}
    <div className="store-theme flex min-h-full flex-col pb-16 sm:pb-0">
      <header className="border-border relative z-50 border-b bg-white print:hidden">
        <div className="bg-brand px-4 py-2 text-center text-xs text-white sm:text-[13px]">{announcement}</div>
        <div className="mx-auto max-w-7xl px-2 sm:px-6">
          {/* Phones: menu + language (start), centred logo, wishlist + cart (end),
              then a full-width search pill. */}
          <div className="relative flex h-14 items-center justify-between sm:hidden">
            <div className="flex items-center">
              <MobileNav
                collections={collections}
                isSignedIn={Boolean(user)}
                isAdmin={isStaffOrAdmin(user)}
                newOrderCount={newOrderCount}
                salesPageVisible={storeSettings.salesPageVisible}
              />
            </div>
            <Link
              href="/"
              aria-label={t("brandName")}
              dir="ltr"
              className="text-brand absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2"
            >
              <LeoFashionLogo variant="mark" className="h-7 w-auto" />
            </Link>
            <div className="flex items-center gap-1">
              <LanguageSwitcher />
              {user && <WishlistIconLink itemCount={wishlistItemCount} />}
              <CartIconLink itemCount={cartItemCount} />
            </div>
          </div>
          <MobileHeaderSearch />

          {/* Tablet/desktop: one row. */}
          <div className="hidden h-[72px] items-center gap-6 sm:flex">
            <Link href="/" aria-label={t("brandName")} dir="ltr" className="text-brand shrink-0">
              <LeoFashionLogo variant="mark" className="h-8 w-auto" />
            </Link>
            <nav aria-label={t("mainNav")} className="flex items-center gap-5 rtl:gap-6">
              <NavMegaMenu label={t("categories")}>
                <CategoriesMenuGrid categories={categoryMenuItems} />
              </NavMegaMenu>
              <NavMegaMenu label={t("brands")}>
                <BrandsMenuGrid brands={brandMenuItems} />
              </NavMegaMenu>
              {storeSettings.salesPageVisible && (
                <Link href="/sale" className="text-sale text-[15px] font-medium transition hover:opacity-80 rtl:text-base">
                  {t("sale")}
                </Link>
              )}
            </nav>
            <div className="flex flex-1 items-center justify-end gap-2">
              <div className="w-full max-w-xs lg:max-w-sm">
                <SearchBox alwaysOpen />
              </div>
              <LanguageSwitcher />
              {user && <WishlistIconLink itemCount={wishlistItemCount} />}
              <CartIconLink itemCount={cartItemCount} />
              {user ? (
                <UserMenu isAdmin={isStaffOrAdmin(user)} newOrderCount={newOrderCount} />
              ) : (
                <Link
                  href="/login"
                  className="text-foreground/80 hover:text-foreground px-2 text-[15px] font-medium transition"
                >
                  {t("signIn")}
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      {/* z-50 on both header and footer is deliberate: FilterBar's loading
          overlay is a fixed inset-0 at a lower z-index, meant to cover only
          the main content area; the opaque header/footer sit above it. */}
      <footer className="relative z-50 bg-[#141414] py-14 text-sm text-white/75 print:hidden">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid grid-cols-1 items-start gap-12 text-center sm:grid-cols-2 sm:text-start lg:grid-cols-3">
            <div className="flex flex-col items-center sm:items-start">
              <LeoFashionLogo variant="full" className="mb-6 h-20 w-auto text-white" />
              <p className="mb-8 max-w-sm">{t("footer")}</p>
              <p className="mb-3 text-xs font-medium tracking-[0.1em] text-white/45 uppercase">
                {t("followUs")}
              </p>
              <SocialLinks />
            </div>

            <div className="flex flex-col items-center gap-2 sm:items-start">
              <p className="mb-2 font-bold text-white">{t("helpHeading")}</p>
              {storeSettings.pickupEnabled && <p>{t("pickupLine")}</p>}
              <p>{t("deliveryLine")}</p>
              <a
                href={`https://wa.me/${storeSettings.shop.whatsApp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-2 hover:text-white hover:underline"
              >
                {t("whatsAppUs")}
              </a>
              <Link href="/terms" className="underline-offset-2 hover:text-white hover:underline">
                {t("termsLink")}
              </Link>
              <Link href="/privacy" className="underline-offset-2 hover:text-white hover:underline">
                {t("privacyLink")}
              </Link>
            </div>

            <div className="flex justify-center sm:col-span-2 sm:justify-start lg:col-span-1">
              <StoreLocationCard
                address={storeSettings.shop.address}
                mapsUrl={storeSettings.shop.mapsUrl}
                hours={storeSettings.shop.hours}
              />
            </div>
          </div>
        </div>
      </footer>
      <WhatsAppButton number={storeSettings.shop.whatsApp} />
      <BottomTabBar cartItemCount={cartItemCount} isSignedIn={Boolean(user)} />
    </div>
    </ConfirmDialogProvider>
  );
}
