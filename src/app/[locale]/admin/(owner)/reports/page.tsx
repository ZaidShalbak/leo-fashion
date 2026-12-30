import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { getFinanceReport, getTotalOwedToSuppliers, getWithdrawalsTotal } from "@/server/finance";
import { businessDateOf, isBusinessDate } from "@/lib/businessDay";
import { REPORT_PERIODS, shiftPeriod, type ReportPeriod } from "@/lib/finance";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReceiptActions } from "@/components/pos/ReceiptActions";
import { formatShopDate, Money } from "@/components/admin/finance/shared";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/reports">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("reportsHeading") };
}

/**
 * Profit and loss for a day, a month or a year: sales minus refunds, cost
 * of what was sold, shop expenses, and money paid to suppliers.
 */
export default async function ReportsPage({ params, searchParams }: PageProps<"/[locale]/admin/reports">) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations("AdminFinance");

  const today = businessDateOf(new Date());
  const period: ReportPeriod = REPORT_PERIODS.includes(sp.period as ReportPeriod)
    ? (sp.period as ReportPeriod)
    : "month";
  const rawDate = typeof sp.date === "string" ? sp.date : "";
  const date = isBusinessDate(rawDate)
    ? rawDate
    : /^\d{4}-\d{2}$/.test(rawDate) && isBusinessDate(`${rawDate}-01`)
      ? `${rawDate}-01`
      : /^\d{4}$/.test(rawDate)
        ? `${rawDate}-01-01`
        : today;

  const [report, owedCents, withdrawnCents] = await Promise.all([
    getFinanceReport(period, date),
    getTotalOwedToSuppliers(),
    getWithdrawalsTotal(period, date),
  ]);

  const intlLocale = locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const fmt = (opts: Intl.DateTimeFormatOptions, d: string) =>
    new Intl.DateTimeFormat(intlLocale, { ...opts, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const title =
    period === "day"
      ? formatShopDate(report.from, locale, "full")
      : period === "month"
        ? fmt({ month: "long", year: "numeric" }, report.from)
        : report.from.slice(0, 4);
  const rowLabel = (key: string) =>
    period === "year" ? fmt({ month: "long" }, `${key}-01`) : fmt({ weekday: "short", day: "numeric" }, key);
  const href = (p: ReportPeriod, d: string) => ({ pathname: "/admin/reports", query: { period: p, date: d } });

  const pl: { label: string; cents: number; negative?: boolean; strong?: boolean; hint?: string }[] = [
    { label: t("inStoreSales"), cents: report.inStoreSalesCents },
    { label: t("onlineSales"), cents: report.onlineSalesCents },
    { label: t("refunds"), cents: report.refundsCents, negative: true },
    { label: t("revenue"), cents: report.revenueCents, strong: true },
    {
      label: t("costOfGoods"),
      cents: report.costCents,
      negative: true,
      hint: report.unknownCostUnits > 0 ? t("unknownCost", { count: report.unknownCostUnits }) : undefined,
    },
    { label: t("grossProfit"), cents: report.grossProfitCents, strong: true },
    ...report.expensesByCategory.map((e) => ({
      label: t(`category_${e.category}`),
      cents: e.amountCents,
      negative: true,
    })),
    { label: t("expensesTotal"), cents: report.expensesCents, negative: true },
    { label: t("netProfit"), cents: report.netProfitCents, strong: true },
    ...(withdrawnCents > 0
      ? [{ label: t("ownerWithdrawals"), cents: withdrawnCents, hint: t("ownerWithdrawalsHint") }]
      : []),
  ];
  const visibleRows = report.rows.filter((r) => r.revenueCents || r.costCents || r.expensesCents);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("reportsHeading")}</h1>
          <p className="text-muted-foreground mt-1">{title}</p>
        </div>
        <ReceiptActions autoPrint={false} label={t("print")} />
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="bg-muted flex rounded-lg p-1">
          {REPORT_PERIODS.map((p) => (
            <Link
              key={p}
              href={href(p, date)}
              className={cn(
                "rounded-md px-4 py-1.5 text-sm font-medium",
                p === period ? "bg-white shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t(`period_${p}`)}
            </Link>
          ))}
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={href(period, shiftPeriod(period, report.from, -1))}>{t("previous")}</Link>
        </Button>
        <form className="flex items-center gap-2">
          <input type="hidden" name="period" value={period} />
          {period === "day" && (
            <Input type="date" name="date" defaultValue={report.from} max={today} className="h-8 w-40" dir="ltr" />
          )}
          {period === "month" && (
            <Input type="month" name="date" defaultValue={report.from.slice(0, 7)} className="h-8 w-40" dir="ltr" />
          )}
          {period === "year" && (
            <Input
              type="number"
              name="date"
              defaultValue={report.from.slice(0, 4)}
              min={2020}
              max={Number(today.slice(0, 4))}
              className="h-8 w-28"
              dir="ltr"
            />
          )}
          <Button type="submit" size="sm" variant="outline">
            {t("show")}
          </Button>
        </form>
        {report.to < today && (
          <Button asChild variant="outline" size="sm">
            <Link href={href(period, shiftPeriod(period, report.from, 1))}>{t("next")}</Link>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: t("revenue"), cents: report.revenueCents },
          { label: t("grossProfit"), cents: report.grossProfitCents },
          { label: t("expensesTotal"), cents: report.expensesCents },
          { label: t("netProfit"), cents: report.netProfitCents, highlight: true },
        ].map((card) => (
          <div key={card.label} className="bg-card rounded-xl border p-4 print:border-black">
            <p className="text-muted-foreground text-sm">{card.label}</p>
            <p
              className={cn(
                "mt-1 text-2xl font-semibold",
                card.highlight && (card.cents < 0 ? "text-destructive" : "text-green-700")
              )}
            >
              <Money cents={card.cents} />
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="bg-card rounded-xl border print:border-black">
          <h2 className="border-b px-4 py-3 font-semibold">{t("profitAndLoss")}</h2>
          <Table>
            <TableBody>
              {pl.map((row) => (
                <TableRow key={row.label} className={row.strong ? "bg-muted/40 font-bold" : undefined}>
                  <TableCell>
                    {row.label}
                    {row.hint && <span className="block text-xs font-normal text-amber-700">{row.hint}</span>}
                  </TableCell>
                  <TableCell className="text-end">
                    <Money cents={row.cents} negative={row.negative} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>

        <section className="bg-card h-fit rounded-xl border print:border-black">
          <h2 className="border-b px-4 py-3 font-semibold">{t("suppliersHeading")}</h2>
          <Table>
            <TableBody>
              <TableRow>
                <TableCell>{t("purchasesInPeriod")}</TableCell>
                <TableCell className="text-end">
                  <Money cents={report.purchasesCents} />
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>{t("paidToSuppliers")}</TableCell>
                <TableCell className="text-end">
                  <Money cents={report.paidToSuppliersCents} />
                </TableCell>
              </TableRow>
              <TableRow className="font-bold">
                <TableCell>
                  {t("totalOwedNow")}
                  <span className="text-muted-foreground block text-xs font-normal">{t("totalOwedHint")}</span>
                </TableCell>
                <TableCell className="text-end text-amber-700">
                  <Money cents={owedCents} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <p className="text-muted-foreground border-t px-4 py-3 text-xs">{t("purchasesVsCostHint")}</p>
        </section>
      </div>

      {period !== "day" && (
        <section className="bg-card rounded-xl border print:border-black">
          <h2 className="border-b px-4 py-3 font-semibold">
            {period === "month" ? t("byDay") : t("byMonth")}
          </h2>
          {visibleRows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center">{t("nothingInPeriod")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{period === "month" ? t("day") : t("month")}</TableHead>
                  <TableHead className="text-end">{t("revenue")}</TableHead>
                  <TableHead className="text-end">{t("costOfGoods")}</TableHead>
                  <TableHead className="text-end">{t("expensesTotal")}</TableHead>
                  <TableHead className="text-end">{t("netProfit")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell>
                      <Link
                        href={period === "month" ? href("day", r.key) : href("month", `${r.key}-01`)}
                        className="hover:underline"
                      >
                        {rowLabel(r.key)}
                      </Link>
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={r.revenueCents} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={r.costCents} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={r.expensesCents} />
                    </TableCell>
                    <TableCell
                      className={cn("text-end font-semibold", r.netProfitCents < 0 && "text-destructive")}
                    >
                      <Money cents={r.netProfitCents} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      )}
    </div>
  );
}
