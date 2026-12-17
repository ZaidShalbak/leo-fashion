import { getLocale } from "next-intl/server";

import { redirect } from "@/i18n/navigation";
import { requireStaff } from "@/server/auth";

export default async function AdminIndexPage() {
  const user = await requireStaff();
  const locale = await getLocale();
  // Staff can't open Products (admin-only): their home is Orders.
  redirect({ href: user.role === "admin" ? "/admin/products" : "/admin/orders", locale });
}
