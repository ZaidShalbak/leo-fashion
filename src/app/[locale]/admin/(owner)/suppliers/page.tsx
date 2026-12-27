import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";

import { getSupplierSummaries } from "@/server/finance";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SupplierForm } from "@/components/admin/finance/SupplierForm";
import { formatShopDate, Money } from "@/components/admin/finance/shared";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/suppliers">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("suppliersHeading") };
}

/** Every supplier with what was bought from them and what's still owed. */
export default async function SuppliersPage({ params }: PageProps<"/[locale]/admin/suppliers">) {
  const { locale } = await params;
  const t = await getTranslations("AdminFinance");
  const suppliers = await getSupplierSummaries();
  const totalOwed = suppliers.reduce((sum, s) => sum + s.owedCents, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("suppliersHeading")}</h1>
          <p className="text-muted-foreground mt-1">{t("suppliersIntro")}</p>
        </div>
        <Button asChild>
          <Link href="/admin/purchases/new">
            <PlusIcon className="size-4" />
            {t("newPurchase")}
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">{t("totalOwed")}</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">
            <Money cents={totalOwed} />
          </p>
        </div>
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">{t("suppliersCount")}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{suppliers.length}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="bg-card rounded-xl border">
          {suppliers.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center">{t("noSuppliers")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("supplierName")}</TableHead>
                  <TableHead className="text-end">{t("bought")}</TableHead>
                  <TableHead className="text-end">{t("paid")}</TableHead>
                  <TableHead className="text-end">{t("owed")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("lastPurchase")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <Link href={`/admin/suppliers/${s.id}`} className="text-primary font-medium hover:underline">
                        {s.name}
                      </Link>
                      {s.phone && (
                        <span dir="ltr" className="text-muted-foreground block text-xs">
                          {s.phone}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={s.boughtCents} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={s.paidCents} />
                    </TableCell>
                    <TableCell className={`text-end font-semibold ${s.owedCents > 0 ? "text-amber-700" : ""}`}>
                      <Money cents={s.owedCents} />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden md:table-cell">
                      {s.lastPurchaseDate ? formatShopDate(s.lastPurchaseDate, locale) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
        <section className="bg-card h-fit space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{t("addSupplier")}</h2>
          <SupplierForm />
        </section>
      </div>
    </div>
  );
}
