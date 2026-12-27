import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { Link } from "@/i18n/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteFinanceRecordButton } from "@/components/admin/finance/DeleteFinanceRecordButton";
import { formatShopDate, Money } from "@/components/admin/finance/shared";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/purchases/[purchaseId]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("purchaseHeading") };
}

export default async function PurchasePage({ params }: PageProps<"/[locale]/admin/purchases/[purchaseId]">) {
  const { locale, purchaseId } = await params;
  const t = await getTranslations("AdminFinance");
  const purchase = await db.purchase.findUnique({
    where: { id: purchaseId },
    include: {
      supplier: { select: { id: true, name: true } },
      createdBy: { select: { name: true, email: true } },
      items: { include: { variant: { select: { productId: true } } }, orderBy: { titleSnapshot: "asc" } },
    },
  });
  if (!purchase) notFound();
  const owedCents = purchase.totalCents - purchase.paidCents;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/purchases" className="text-muted-foreground text-sm hover:underline">
          {t("purchasesHeading")}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {t("purchaseHeading")} · {formatShopDate(purchase.purchaseDate, locale, "full")}
        </h1>
        <p className="text-muted-foreground mt-1">
          <Link href={`/admin/suppliers/${purchase.supplier.id}`} className="text-primary hover:underline">
            {purchase.supplier.name}
          </Link>
          {purchase.createdBy && <> · {t("recordedBy", { name: purchase.createdBy.name ?? purchase.createdBy.email })}</>}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">{t("total")}</p>
          <p className="mt-1 text-2xl font-semibold">
            <Money cents={purchase.totalCents} />
          </p>
        </div>
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">
            {t("paidAtPurchase")}
            {purchase.paidMethod && ` · ${t(`method_${purchase.paidMethod}`)}`}
          </p>
          <p className="mt-1 text-2xl font-semibold">
            <Money cents={purchase.paidCents} />
          </p>
        </div>
        {owedCents > 0 && (
          <div className="bg-card rounded-xl border p-4">
            <p className="text-muted-foreground text-sm">{t("onCreditAmount")}</p>
            <p className="mt-1 text-2xl font-semibold text-amber-700">
              <Money cents={owedCents} />
            </p>
          </div>
        )}
      </div>
      {purchase.note && <p className="bg-card rounded-xl border p-4">{purchase.note}</p>}

      <section className="bg-card rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("item")}</TableHead>
              <TableHead>{t("qty")}</TableHead>
              <TableHead className="text-end">{t("unitCost")}</TableHead>
              <TableHead className="text-end">{t("total")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchase.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  {item.variant ? (
                    <Link href={`/admin/products/${item.variant.productId}/edit`} className="hover:underline">
                      <bdi>{item.titleSnapshot}</bdi>
                    </Link>
                  ) : (
                    <bdi>{item.titleSnapshot}</bdi>
                  )}
                </TableCell>
                <TableCell className="tabular-nums">{item.quantity}</TableCell>
                <TableCell className="text-end">
                  <Money cents={item.unitCostCents} />
                </TableCell>
                <TableCell className="text-end font-medium">
                  <Money cents={item.unitCostCents * item.quantity} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section className="bg-card space-y-2 rounded-xl border p-4">
        <h2 className="font-semibold">{t("deletePurchaseHeading")}</h2>
        <p className="text-muted-foreground text-sm">{t("deletePurchaseHint")}</p>
        <div className="flex justify-start">
          <DeleteFinanceRecordButton
            kind="purchase"
            id={purchase.id}
            afterDeleteHref="/admin/purchases"
            label={t("deletePurchase")}
          />
        </div>
      </section>
    </div>
  );
}
