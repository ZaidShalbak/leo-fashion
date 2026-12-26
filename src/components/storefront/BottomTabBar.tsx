"use client";

import { useTranslations } from "next-intl";
import { HomeIcon, LayoutGridIcon, SearchIcon, ShoppingBagIcon, UserIcon } from "lucide-react";

import { Link, usePathname } from "@/i18n/navigation";

/**
 * Phone-only navigation fixed to the bottom of the screen (hidden from
 * `sm` up, where the header carries the same links). Thumbs reach the
 * bottom of a phone more easily than the top, and the five places people
 * go most stay one tap away. The page adds bottom padding for it (see the
 * storefront layout) so it never covers content.
 */
export function BottomTabBar({ cartItemCount, isSignedIn }: { cartItemCount: number; isSignedIn: boolean }) {
  const t = useTranslations("BottomTabBar");
  const pathname = usePathname();

  const tabs = [
    { href: "/", label: t("home"), Icon: HomeIcon, active: pathname === "/" },
    {
      href: "/categories",
      label: t("categories"),
      Icon: LayoutGridIcon,
      active:
        pathname.startsWith("/categories") ||
        pathname.startsWith("/collections") ||
        pathname.startsWith("/brands") ||
        pathname.startsWith("/sale"),
    },
    { href: "/search", label: t("search"), Icon: SearchIcon, active: pathname.startsWith("/search") },
    {
      href: "/cart",
      label: t("cart"),
      Icon: ShoppingBagIcon,
      active: pathname.startsWith("/cart") || pathname.startsWith("/checkout"),
      badge: cartItemCount,
    },
    {
      href: isSignedIn ? "/account" : "/login",
      label: t("account"),
      Icon: UserIcon,
      active: pathname.startsWith("/account") || pathname.startsWith("/login") || pathname.startsWith("/signup"),
    },
  ];

  return (
    <nav
      aria-label={t("label")}
      className="border-border fixed inset-x-0 bottom-0 z-50 grid h-16 grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden"
    >
      {tabs.map(({ href, label, Icon, active, badge }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            active ? "text-brand font-bold shadow-[inset_0_3px_0_var(--color-brand)]" : "text-muted-foreground"
          }`}
        >
          <span className="relative">
            <Icon className="size-[22px]" strokeWidth={active ? 2 : 1.6} aria-hidden="true" />
            {badge ? (
              <span className="bg-foreground absolute -top-1.5 -end-2.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-medium text-white">
                {badge > 9 ? "9+" : badge}
              </span>
            ) : null}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
