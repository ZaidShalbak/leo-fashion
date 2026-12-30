"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BadgePercentIcon,
  CalendarCheckIcon,
  ChartColumnIcon,
  ChartPieIcon,
  ClipboardListIcon,
  HandCoinsIcon,
  HandshakeIcon,
  HouseIcon,
  ImageIcon,
  LayersIcon,
  MenuIcon,
  PackagePlusIcon,
  PercentIcon,
  ReceiptIcon,
  ScanBarcodeIcon,
  ScanLineIcon,
  ShirtIcon,
  StoreIcon,
  TagIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
  XIcon,
  CircleHelpIcon,
} from "lucide-react";

import { Link, usePathname } from "@/i18n/navigation";

// Icons are looked up here by name: a Server Component can't pass the
// icon components themselves to this Client Component.
const ICONS = {
  home: HouseIcon,
  pos: ReceiptIcon,
  orders: ClipboardListIcon,
  dayReport: CalendarCheckIcon,
  debts: HandCoinsIcon,
  products: ShirtIcon,
  inventory: WarehouseIcon,
  barcodes: ScanBarcodeIcon,
  scan: ScanLineIcon,
  brands: TagIcon,
  categories: LayersIcon,
  banners: ImageIcon,
  discountCodes: PercentIcon,
  sales: BadgePercentIcon,
  delivery: TruckIcon,
  shop: StoreIcon,
  analytics: ChartColumnIcon,
  reports: ChartPieIcon,
  expenses: WalletIcon,
  suppliers: HandshakeIcon,
  purchases: PackagePlusIcon,
  staff: UsersIcon,
  help: CircleHelpIcon,
} as const;

export type AdminNavIcon = keyof typeof ICONS;
export type AdminNavItem = { href: string; label: string; icon: AdminNavIcon };
export type AdminNavGroup = { key: string; label: string | null; items: AdminNavItem[] };

function isActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NewOrdersCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="bg-destructive ms-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-none font-bold text-white">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function NavList({
  groups,
  newOrderCount,
  onNavigate,
}: {
  groups: AdminNavGroup[];
  newOrderCount: number;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.key} className="space-y-1">
          {group.label && (
            <p className="text-muted-foreground px-3 pb-1 text-xs font-bold tracking-wide">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-[0.9375rem] font-medium transition ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-foreground/80 hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                {item.icon === "orders" && <NewOrdersCount count={newOrderCount} />}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Desktop sidebar: always visible from the `lg` breakpoint up. */
export function AdminSidebar({
  groups,
  newOrderCount,
}: {
  groups: AdminNavGroup[];
  newOrderCount: number;
}) {
  return (
    <nav className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6">
      <NavList groups={groups} newOrderCount={newOrderCount} />
    </nav>
  );
}

/** Phone/tablet menu: a button that slides the same list in from the side. */
export function AdminMobileNav({
  groups,
  newOrderCount,
  openMenuLabel,
  closeMenuLabel,
  viewStoreLabel,
  footer,
}: {
  groups: AdminNavGroup[];
  newOrderCount: number;
  openMenuLabel: string;
  closeMenuLabel: string;
  viewStoreLabel: string;
  /** Extra controls at the bottom of the menu (sign out on phones). */
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-label={openMenuLabel}
        className="border-border text-foreground relative flex size-10 items-center justify-center rounded-lg border bg-white"
      >
        <MenuIcon className="size-5" aria-hidden="true" />
        {newOrderCount > 0 && (
          <span className="bg-destructive absolute -top-1 -end-1 size-3 rounded-full ring-2 ring-white" />
        )}
      </button>

      {/* Portalled to <body>: the sticky header's backdrop blur would
          otherwise trap this fixed panel inside the header's own box. */}
      {open &&
        createPortal(
          <div className="admin-theme fixed inset-0 z-50" role="dialog" aria-modal="true">
            <button
              type="button"
              aria-label={closeMenuLabel}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <div className="bg-background absolute inset-y-0 start-0 flex w-[19rem] max-w-[85vw] flex-col shadow-xl">
              <div className="border-border flex items-center justify-between border-b px-4 py-3">
                <span dir="ltr" className="text-lg font-bold">
                  Leo Fashion
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={closeMenuLabel}
                  className="flex size-10 items-center justify-center rounded-lg"
                >
                  <XIcon className="size-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <NavList
                  groups={groups}
                  newOrderCount={newOrderCount}
                  onNavigate={() => setOpen(false)}
                />
              </div>
              <Link
                href="/"
                onClick={() => setOpen(false)}
                className="border-border text-foreground/80 flex min-h-12 items-center gap-2 border-t px-6 text-[0.9375rem]"
              >
                <StoreIcon className="size-4" aria-hidden="true" />
                {viewStoreLabel}
              </Link>
              {footer && <div className="border-border border-t px-6 py-3">{footer}</div>}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
