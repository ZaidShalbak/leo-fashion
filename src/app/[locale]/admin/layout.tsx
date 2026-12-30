import type { Metadata } from "next";
import { StoreIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import { SignOutButton } from "@/components/storefront/SignOutButton";
import {
  AdminMobileNav,
  AdminSidebar,
  type AdminNavGroup,
  type AdminNavIcon,
} from "@/components/admin/AdminNav";
import { AdminLanguageSwitcher } from "@/components/admin/AdminLanguageSwitcher";
import { HelpButton } from "@/components/admin/help/HelpButton";
import { ConfirmDialogProvider } from "@/components/providers/ConfirmDialogProvider";

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]/admin">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminLayout" });
  return {
    title: { default: t("metaTitle"), template: `%s — ${t("metaTitle")}` },
    description: t("metaDescription"),
  };
}

// The menu, grouped the way the shop works: selling, products, the store
// front, and running the business.
const NAV_GROUPS: readonly {
  key: string;
  labelKey: string | null;
  items: readonly {
    href: string;
    labelKey: string;
    icon: AdminNavIcon;
    // staff: also shown to (and usable by) staff accounts. Unmarked items
    // are admin-only, enforced by the (owner) route group's layout.
    staff?: boolean;
  }[];
}[] = [
  {
    key: "home",
    labelKey: null,
    items: [{ href: "/admin", labelKey: "navToday", icon: "home", staff: true }],
  },
  {
    key: "selling",
    labelKey: "navGroupSelling",
    items: [
      { href: "/pos", labelKey: "navPos", icon: "pos", staff: true },
      { href: "/admin/orders", labelKey: "navOrders", icon: "orders", staff: true },
      { href: "/admin/day-report", labelKey: "navDayReport", icon: "dayReport", staff: true },
      { href: "/admin/debts", labelKey: "navDebts", icon: "debts", staff: true },
    ],
  },
  {
    key: "products",
    labelKey: "navGroupProducts",
    items: [
      { href: "/admin/products", labelKey: "navProducts", icon: "products" },
      { href: "/admin/inventory", labelKey: "navInventory", icon: "inventory", staff: true },
      { href: "/admin/barcodes", labelKey: "navBarcodes", icon: "barcodes", staff: true },
      { href: "/admin/scan", labelKey: "navScan", icon: "scan", staff: true },
    ],
  },
  {
    key: "store",
    labelKey: "navGroupStore",
    items: [
      { href: "/admin/brands", labelKey: "navBrands", icon: "brands" },
      { href: "/admin/collections", labelKey: "navCategories", icon: "categories" },
      { href: "/admin/hero-banners", labelKey: "navHeroBanners", icon: "banners" },
      { href: "/admin/discount-codes", labelKey: "navDiscountCodes", icon: "discountCodes" },
      { href: "/admin/sales", labelKey: "navSales", icon: "sales" },
      { href: "/admin/delivery-zones", labelKey: "navDeliveryAreas", icon: "delivery" },
      { href: "/admin/shop", labelKey: "navShop", icon: "shop" },
    ],
  },
  {
    key: "money",
    labelKey: "navGroupMoney",
    items: [
      { href: "/admin/reports", labelKey: "navReports", icon: "reports" },
      { href: "/admin/expenses", labelKey: "navExpenses", icon: "expenses", staff: true },
      { href: "/admin/purchases", labelKey: "navPurchases", icon: "purchases" },
      { href: "/admin/suppliers", labelKey: "navSuppliers", icon: "suppliers" },
    ],
  },
  {
    key: "management",
    labelKey: "navGroupManagement",
    items: [
      { href: "/admin/analytics", labelKey: "navAnalytics", icon: "analytics" },
      { href: "/admin/staff", labelKey: "navStaff", icon: "staff" },
    ],
  },
  {
    key: "help",
    labelKey: null,
    items: [{ href: "/admin/help", labelKey: "navHelp", icon: "help", staff: true }],
  },
];

/**
 * Nested layout under src/app/[locale]/layout.tsx, which provides
 * <html>/<body>, fonts and NextIntlClientProvider.
 *
 * The `admin-theme` class switches the dashboard to its own palette and
 * slightly larger text (see globals.css): a light grey page, white panels,
 * darker text and one blue accent. The sidebar comes first in DOM order, so
 * flex-row puts it on the correct side in both LTR and RTL. Below `lg` it's
 * replaced by a slide-in menu (AdminMobileNav).
 */
export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  // Explicit gate — a route living under /admin is not itself a security
  // boundary, per CLAUDE.md. Staff get in here too, but only to the pages
  // outside the (owner) route group, which re-checks requireAdmin(); every
  // server action checks its own role as well.
  const user = await requireStaff();
  const isAdmin = user.role === "admin";
  const newOrderCount = await db.order.count({ where: { viewedByAdminAt: null } });
  const t = await getTranslations("AdminLayout");

  const navGroups: AdminNavGroup[] = NAV_GROUPS.map((group) => ({
    key: group.key,
    label: group.labelKey ? t(group.labelKey) : null,
    items: group.items
      .filter((item) => isAdmin || item.staff)
      .map((item) => ({ href: item.href, icon: item.icon, label: t(item.labelKey) })),
  })).filter((group) => group.items.length > 0);

  return (
    <ConfirmDialogProvider>
      <div className="admin-theme bg-muted flex min-h-full flex-1 flex-col">
        <header className="border-border sticky top-0 z-30 border-b bg-white/95 backdrop-blur print:hidden">
          <div className="mx-auto flex h-16 max-w-[90rem] items-center justify-between gap-4 px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <AdminMobileNav
                groups={navGroups}
                newOrderCount={newOrderCount}
                openMenuLabel={t("openMenu")}
                closeMenuLabel={t("closeMenu")}
                viewStoreLabel={t("viewStore")}
                footer={<SignOutButton label={t("signOut")} pendingLabel={t("signingOut")} />}
              />
              <Link href="/admin" dir="ltr" className="text-lg font-bold tracking-tight">
                Leo Fashion
                <span className="text-muted-foreground ms-2 hidden text-sm font-medium sm:inline">
                  {t("adminTag")}
                </span>
              </Link>
            </div>
            <div className="flex items-center gap-3">
              <HelpButton isAdmin={isAdmin} />
              <AdminLanguageSwitcher />
              <Link
                href="/"
                className="text-foreground/80 hover:text-foreground hidden items-center gap-1.5 text-sm font-medium transition sm:flex"
              >
                <StoreIcon className="size-4" aria-hidden="true" />
                {t("viewStore")}
              </Link>
              <div className="hidden sm:block">
                <SignOutButton label={t("signOut")} pendingLabel={t("signingOut")} />
              </div>
            </div>
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-[90rem] flex-1 gap-6 px-3 py-4 sm:px-4 sm:py-6 lg:px-6">
          <aside className="hidden w-60 shrink-0 lg:block print:hidden">
            <AdminSidebar groups={navGroups} newOrderCount={newOrderCount} />
          </aside>
          <main className="border-border min-w-0 flex-1 rounded-2xl border bg-white p-4 shadow-sm sm:p-6 lg:p-8 print:border-0 print:p-0 print:shadow-none">
            {children}
          </main>
        </div>
      </div>
    </ConfirmDialogProvider>
  );
}
