import { requireAdmin } from "@/server/auth";

/**
 * Admin-only part of the dashboard. The parent admin layout also lets
 * staff in (requireStaff), for the sale screen's companions: orders,
 * inventory and barcodes. Everything grouped here (catalog, prices,
 * promotions, banners, delivery, analytics, staff) is the owner's alone.
 * The route group doesn't change any URL. Each server action these pages
 * call still checks requireAdmin() itself.
 */
export default async function OwnerOnlyLayout({ children }: LayoutProps<"/[locale]/admin">) {
  await requireAdmin();
  return children;
}
