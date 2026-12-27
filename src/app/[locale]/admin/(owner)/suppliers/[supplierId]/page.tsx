import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";

import { db } from "@/server/db";
import { supplierBalanceCents } from "@/lib/finance";
import { businessDateOf } from "@/lib/businessDay";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SupplierForm } from "@/components/admin/finance/SupplierForm";
import { MoneyOutForm } from "@/components/admin/finance/MoneyOutForm";
import { DeleteFinanceRecordButton } from "@/components/admin/finance/DeleteFinanceRecordButton";
import { formatShopDate, Money } from "@/components/admin/finance/shared";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/suppliers/[supplierId]">): Promise<Metadata> {
  const { supplierId } = await params;
  const supplier = await db.supplier.findUnique({ where: { id: supplierId }, select: { name: true } });
  return { title: supplier?.name ?? "" };
}

/** One supplier: balance, a statement of purchases and payments, and a payment form. */
export default async function SupplierPage({ params }: PageProps<"/[locale]/admin/suppliers/[supplierId]">) {
  const { locale, supplierId } = await params;
  const t = await getTranslations("AdminFinance");
  const supplier = await db.supplier.findUnique({
    where: { id: supplierId },
    include: {
      purchases: { include: { _count: { select: { items: true } } } },
      payments: true,
    },
  });
  if (!supplier) notFound();

  const owedCents = supplierBalanceCents(supplier.purchases, supplier.payments);
  const boughtCents = supplier.purchases.reduce((sum, p) => sum + p.totalCents, 0);

  // A statement, newest first: each purchase adds what wasn't paid at the
  // time; each later payment takes off.
  const entries = [
    ...supplier.purchases.map((p) => ({
      kind: "purchase" as const,
      id: p.id,
      date: p.purchaseDate,
      createdAt: p.createdAt,
      totalCents: p.totalCents,
      paidCents: p.paidCents,
      method: p.paidMethod,
      note: p.note,
      itemCount: p._count.items,
    })),
    ...supplier.payments.map((p) => ({
      kind: "payment" as const,
      id: p.id,
      date: p.paidDate,
      createdAt: p.createdAt,
      totalCents: 0,
      paidCents: p.amountCents,
      method: p.method,
      note: p.note,
      itemCount: 0,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/suppliers" className="text-muted-foreground text-sm hover:underline">
            {t("suppliersHeading")}
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">{supplier.name}</h1>
          {supplier.phone && (
            <a href={`tel:${supplier.phone}`} dir="ltr" className="text-muted-foreground text-sm">
              {supplier.phone}
            </a>
          )}
        </div>
        <Button asChild>
          <Link href={{ pathname: "/admin/purchases/new", query: { supplier: supplier.id } }}>
            <PlusIcon className="size-4" />
            {t("newPurchase")}
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">{t("owed")}</p>
          <p className={`mt-1 text-2xl font-semibold ${owedCents > 0 ? "text-amber-700" : ""}`}>
            <Money cents={owedCents} />
          </p>
        </div>
        <div className="bg-card rounded-xl border p-4">
          <p className="text-muted-foreground text-sm">{t("bought")}</p>
          <p className="mt-1 text-2xl font-semibold">
            <Money cents={boughtCents} />
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="bg-card rounded-xl border">
          <h2 className="border-b px-4 py-3 font-semibold">{t("statement")}</h2>
          {entries.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center">{t("noStatement")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("entry")}</TableHead>
                  <TableHead className="text-end">{t("bought")}</TableHead>
                  <TableHead className="text-end">{t("paid")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={`${e.kind}-${e.id}`}>
                    <TableCell className="whitespace-nowrap">{formatShopDate(e.date, locale)}</TableCell>
                    <TableCell>
                      {e.kind === "purchase" ? (
                        <Link href={`/admin/purchases/${e.id}`} className="text-primary font-medium hover:underline">
                          {t("purchaseEntry", { count: e.itemCount })}
                        </Link>
                      ) : (
                        <span className="font-medium">{t("paymentEntry")}</span>
                      )}
                      {e.method && e.paidCents > 0 && (
                        <span className="text-muted-foreground ms-2 text-xs">{t(`method_${e.method}`)}</span>
                      )}
                      {e.note && <span className="text-muted-foreground block text-xs">{e.note}</span>}
                    </TableCell>
                    <TableCell className="text-end">{e.totalCents ? <Money cents={e.totalCents} /> : ""}</TableCell>
                    <TableCell className="text-end">{e.paidCents ? <Money cents={e.paidCents} /> : ""}</TableCell>
                    <TableCell>
                      {e.kind === "payment" && <DeleteFinanceRecordButton kind="payment" id={e.id} />}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        <div className="space-y-6">
          <section className="bg-card space-y-3 rounded-xl border p-4">
            <h2 className="font-semibold">{t("recordPayment")}</h2>
            <MoneyOutForm supplierId={supplier.id} today={businessDateOf(new Date())} canPickDate />
          </section>
          <section className="bg-card space-y-3 rounded-xl border p-4">
            <h2 className="font-semibold">{t("editSupplier")}</h2>
            <SupplierForm supplier={{ id: supplier.id, name: supplier.name, phone: supplier.phone, notes: supplier.notes }} />
            {entries.length === 0 && (
              <DeleteFinanceRecordButton
                kind="supplier"
                id={supplier.id}
                afterDeleteHref="/admin/suppliers"
                label={t("deleteSupplier")}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
