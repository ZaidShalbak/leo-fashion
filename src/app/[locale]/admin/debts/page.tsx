import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { getCreditSales } from "@/server/credit";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/admin/finance/shared";
import { CreditPaymentForm } from "@/components/admin/CreditPaymentForm";
import { normalizeBarcode } from "@/lib/barcode";
import { SHOP_TIME_ZONE } from "@/lib/businessDay";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/debts">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminDebts" });
  return { title: t("heading") };
}

const SHOW = ["owed", "paid", "all"] as const;

/**
 * Credit sales (دين): who owes what, and recording what they pay. Staff
 * and admins alike; a sale goes on credit from the counter.
 */
export default async function DebtsPage({ params, searchParams }: PageProps<"/[locale]/admin/debts">) {
  await requireStaff();
  const { locale } = await params;
  const query = await searchParams;
  const t = await getTranslations("AdminDebts");

  const show = SHOW.find((s) => s === query.show) ?? "owed";
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const qDigits = normalizeBarcode(q).replace(/\D/g, "");

  const all = await getCreditSales();
  const owedTotal = all.reduce((sum, sale) => sum + sale.balanceCents, 0);
  const owedCount = all.filter((sale) => sale.balanceCents > 0).length;
  const rows = all.filter(
    (sale) =>
      (show === "all" || (show === "owed" ? sale.balanceCents > 0 : sale.balanceCents === 0)) &&
      (!q ||
        sale.customerName.toLowerCase().includes(q.toLowerCase()) ||
        sale.label === q ||
        (qDigits.length >= 3 && (sale.customerPhone ?? "").replace(/\D/g, "").includes(qDigits)))
  );

  const format = new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
    timeZone: SHOP_TIME_ZONE,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground mt-1">{t("intro")}</p>
      </div>

      <div className="bg-card flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border p-4">
        <div>
          <p className="text-muted-foreground text-sm">{t("totalOwed")}</p>
          <p className="text-2xl font-bold">
            <Money cents={owedTotal} />
          </p>
        </div>
        <p className="text-muted-foreground text-sm">{t("salesOwed", { count: owedCount })}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SHOW.map((s) => (
          <Button key={s} asChild size="sm" variant={show === s ? "default" : "outline"}>
            <Link href={{ pathname: "/admin/debts", query: { show: s, ...(q ? { q } : {}) } }}>{t(`show_${s}`)}</Link>
          </Button>
        ))}
        <form className="flex items-center gap-2">
          <input type="hidden" name="show" value={show} />
          <Input name="q" defaultValue={q} placeholder={t("searchPlaceholder")} className="h-9 w-64" />
          <Button type="submit" size="sm" variant="outline">
            {t("search")}
          </Button>
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center">
          {show === "owed" && !q ? t("emptyOwed") : t("empty")}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((sale) => (
            <li key={sale.orderId} className="bg-card space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{sale.customerName || t("noName")}</p>
                  {sale.customerPhone && (
                    <a href={`tel:${sale.customerPhone}`} dir="ltr" className="text-brand text-sm underline">
                      {sale.customerPhone}
                    </a>
                  )}
                  <p className="text-muted-foreground text-sm">
                    <Link href={`/admin/orders/${sale.orderId}`} className="underline">
                      {t("receipt", { number: sale.label })}
                    </Link>{" "}
                    · {format.format(sale.createdAt)}
                    {sale.soldBy && ` · ${t("soldBy", { name: sale.soldBy })}`}
                  </p>
                </div>
                <dl className="grid grid-cols-3 gap-x-6 text-sm">
                  <dt className="text-muted-foreground">{t("total")}</dt>
                  <dt className="text-muted-foreground">{t("paid")}</dt>
                  <dt className="text-muted-foreground">{t("owed")}</dt>
                  <dd>
                    <Money cents={sale.totalCents} />
                  </dd>
                  <dd>
                    <Money cents={sale.paidCents} />
                  </dd>
                  <dd className={cn("font-bold", sale.balanceCents > 0 ? "text-amber-800" : "text-green-700")}>
                    <Money cents={sale.balanceCents} />
                  </dd>
                </dl>
              </div>

              {(sale.payments.length > 0 || sale.returnedCents > 0) && (
                <ul className="text-muted-foreground space-y-0.5 border-t pt-2 text-sm">
                  {sale.payments.map((p) => (
                    <li key={p.id}>
                      {format.format(p.createdAt)} · {p.method === "card" ? t("card") : t("cash")} ·{" "}
                      <Money cents={p.amountCents} />
                      {p.receivedBy && ` · ${p.receivedBy}`}
                    </li>
                  ))}
                  {sale.returnedCents > 0 && (
                    <li>
                      {t("returnedOff")} <Money cents={sale.returnedCents} />
                    </li>
                  )}
                </ul>
              )}

              {sale.balanceCents > 0 && (
                <div className="border-t pt-3">
                  <CreditPaymentForm orderId={sale.orderId} balanceCents={sale.balanceCents} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
