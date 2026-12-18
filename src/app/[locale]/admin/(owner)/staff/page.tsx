import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { requireAdmin } from "@/server/auth";
import { getStoreSettings } from "@/server/settings";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddStaffForm } from "@/components/admin/AddStaffForm";
import { RemoveStaffButton } from "@/components/admin/RemoveStaffButton";
import { StaffDiscountLimitForm } from "@/components/admin/StaffDiscountLimitForm";
import { ReturnWindowForm } from "@/components/admin/ReturnWindowForm";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/staff">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminStaff" });
  return { title: t("metaTitle") };
}

export default async function AdminStaffPage() {
  await requireAdmin();
  const t = await getTranslations("AdminStaff");

  const [staff, settings] = await Promise.all([
    db.user.findMany({
      where: { role: "staff" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        _count: { select: { soldOrders: true } },
      },
    }),
    getStoreSettings(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t("intro")}</p>
      </div>

      <AddStaffForm />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead>{t("email")}</TableHead>
            <TableHead>{t("columnSales")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {staff.map((member) => (
            <TableRow key={member.id}>
              <TableCell>{member.name ?? "—"}</TableCell>
              <TableCell dir="ltr" className="text-start">
                {member.email}
              </TableCell>
              <TableCell>{member._count.soldOrders}</TableCell>
              <TableCell className="text-end">
                <RemoveStaffButton userId={member.id} name={member.name ?? member.email} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {staff.length === 0 && <p className="text-muted-foreground text-sm">{t("empty")}</p>}

      <StaffDiscountLimitForm initialPercent={settings.posMaxStaffDiscountPercent} />
      <ReturnWindowForm initialDays={settings.posReturnWindowDays} />
    </div>
  );
}
