import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatShopDate, Money } from "@/components/admin/finance/shared";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/purchases">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("purchasesHeading") };
}

/** Goods bought from suppliers, newest first. */
export default async function PurchasesPage({ params }: PageProps<"/[locale]/admin/purchases">) {
  const { locale } = await params;
  const t = await getTranslations("AdminFinance");
  const purchases = await db.purchase.findMany({
    orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
    take: 200,
    include: {
      supplier: { select: { id: true, name: true } },
      items: { select: { quantity: true } },
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("purchasesHeading")}</h1>
          <p className="text-muted-foreground mt-1">{t("purchasesIntro")}</p>
        </div>
        <Button asChild>
          <Link href="/admin/purchases/new">
            <PlusIcon className="size-4" />
            {t("newPurchase")}
          </Link>
        </Button>
      </div>

      <section className="bg-card rounded-xl border">
        {purchases.length === 0 ? (
          <p className="text-muted-foreground p-6 text-center">{t("noPurchases")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("supplier")}</TableHead>
                <TableHead>{t("units")}</TableHead>
                <TableHead className="text-end">{t("total")}</TableHead>
                <TableHead className="text-end">{t("paidAtPurchase")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchases.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-nowrap">
                    <Link href={`/admin/purchases/${p.id}`} className="text-primary font-medium hover:underline">
                      {formatShopDate(p.purchaseDate, locale)}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link href={`/admin/suppliers/${p.supplier.id}`} className="hover:underline">
                      {p.supplier.name}
                    </Link>
                  </TableCell>
                  <TableCell className="tabular-nums">{p.items.reduce((s, i) => s + i.quantity, 0)}</TableCell>
                  <TableCell className="text-end font-medium">
                    <Money cents={p.totalCents} />
                  </TableCell>
                  <TableCell className="text-end">
                    <Money cents={p.paidCents} />
                    {p.paidCents < p.totalCents && (
                      <span className="block text-xs text-amber-700">
                        {t("onCreditAmount")} <Money cents={p.totalCents - p.paidCents} />
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
