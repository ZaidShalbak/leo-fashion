import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { getDayReport } from "@/server/dayReport";
import { businessDateOf, isBusinessDate, SHOP_TIME_ZONE } from "@/lib/businessDay";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { ReceiptActions } from "@/components/pos/ReceiptActions";
import { TillPanel } from "@/components/admin/TillPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/day-report">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminDayReport" });
  return { title: t("metaTitle") };
}

function Money({ cents, negative }: { cents: number; negative?: boolean }) {
  return (
    <span dir="ltr" className="tabular-nums">
      {negative && cents > 0 ? "−" : ""}
      {formatPriceCents(cents)}
    </span>
  );
}

function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * End-of-day report for the shop counter: the day's in-store sales,
 * refunds, per-staff totals and online orders, plus opening and closing
 * the till. Staff see today only; admins can pick any day.
 */
export default async function DayReportPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/day-report">) {
  const user = await requireStaff();
  const isAdmin = user.role === "admin";
  const { locale } = await params;
  const { date: dateParam } = await searchParams;
  const t = await getTranslations("AdminDayReport");

  const today = businessDateOf(new Date());
  const date =
    isAdmin && typeof dateParam === "string" && isBusinessDate(dateParam) ? dateParam : today;

  const [report, till] = await Promise.all([
    getDayReport(date),
    db.tillDay.findUnique({
      where: { businessDate: date },
      include: {
        openedBy: { select: { name: true, email: true } },
        closedBy: { select: { name: true, email: true } },
      },
    }),
  ]);

  const intlLocale = locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const dateLabel = new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  const timeLabel = (instant: Date) =>
    new Intl.DateTimeFormat(intlLocale, { timeStyle: "short", timeZone: SHOP_TIME_ZONE }).format(instant);

  const rows: { label: string; cents: number; count?: number; negative?: boolean; strong?: boolean }[] = [
    { label: t("salesCash"), cents: report.inStore.cash.cents, count: report.inStore.cash.count },
    { label: t("salesCard"), cents: report.inStore.card.cents, count: report.inStore.card.count },
    { label: t("refundsCash"), cents: report.returns.cash.cents, count: report.returns.cash.count, negative: true },
    { label: t("refundsCard"), cents: report.returns.card.cents, count: report.returns.card.count, negative: true },
    { label: t("net"), cents: report.netCents, strong: true },
    ...(report.cashOut.expensesCents > 0
      ? [{ label: t("cashOutExpenses"), cents: report.cashOut.expensesCents, negative: true }]
      : []),
    ...(report.cashOut.suppliersCents > 0
      ? [{ label: t("cashOutSuppliers"), cents: report.cashOut.suppliersCents, negative: true }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
          <p className="text-muted-foreground mt-1">{dateLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {isAdmin && (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={{ pathname: "/admin/day-report", query: { date: shiftDate(date, -1) } }}>
                  {t("previousDay")}
                </Link>
              </Button>
              <form className="flex items-center gap-2">
                <Input type="date" name="date" defaultValue={date} max={today} className="h-8 w-40" dir="ltr" />
                <Button type="submit" size="sm" variant="outline">
                  {t("show")}
                </Button>
              </form>
              {date < today && (
                <Button asChild variant="outline" size="sm">
                  <Link href={{ pathname: "/admin/day-report", query: { date: shiftDate(date, 1) } }}>
                    {t("nextDay")}
                  </Link>
                </Button>
              )}
            </>
          )}
          <ReceiptActions autoPrint={false} label={t("print")} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: t("salesCount"), value: <span className="tabular-nums">{report.inStore.count}</span> },
          { label: t("salesTotal"), value: <Money cents={report.inStore.totalCents} /> },
          { label: t("discounts"), value: <Money cents={report.inStore.discountCents} /> },
          {
            label: t("returnsTotal", { count: report.returns.count }),
            value: <Money cents={report.returns.refundCents} negative />,
          },
        ].map((card) => (
          <div key={card.label} className="bg-card rounded-lg border p-3 print:border-black">
            <p className="text-muted-foreground text-sm">{card.label}</p>
            <p className="mt-1 text-xl font-semibold">{card.value}</p>
          </div>
        ))}
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("byMethodHeading")}</h2>
        <Table>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label} className={row.strong ? "font-bold" : undefined}>
                <TableCell>{row.label}</TableCell>
                <TableCell className="text-muted-foreground">
                  {row.count !== undefined ? t("countLabel", { count: row.count }) : ""}
                </TableCell>
                <TableCell className="text-end">
                  <Money cents={row.cents} negative={row.negative} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <TillPanel
        date={date}
        till={
          till
            ? {
                openingCashCents: till.openingCashCents,
                openedBy: till.openedBy ? (till.openedBy.name ?? till.openedBy.email) : null,
                countedCashCents: till.countedCashCents,
                expectedCashCents: till.expectedCashCents,
                closedBy: till.closedBy ? (till.closedBy.name ?? till.closedBy.email) : null,
                closedAt: till.closedAt?.toISOString() ?? null,
                note: till.note,
              }
            : null
        }
        cashNetCents={report.cashNetCents}
        isAdmin={isAdmin}
        canEdit={isAdmin || date === today}
        closedAtLabel={till?.closedAt ? timeLabel(till.closedAt) : null}
      />

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("byStaffHeading")}</h2>
        {report.byStaff.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noSales")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("staffColumn")}</TableHead>
                <TableHead>{t("salesColumn")}</TableHead>
                <TableHead className="text-end">{t("salesTotal")}</TableHead>
                <TableHead>{t("returnsColumn")}</TableHead>
                <TableHead className="text-end">{t("refundsColumn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.byStaff.map((row) => (
                <TableRow key={row.userId ?? "none"}>
                  <TableCell>{row.name ?? t("unknownStaff")}</TableCell>
                  <TableCell className="tabular-nums">{row.salesCount}</TableCell>
                  <TableCell className="text-end">
                    <Money cents={row.salesCents} />
                  </TableCell>
                  <TableCell className="tabular-nums">{row.returnsCount}</TableCell>
                  <TableCell className="text-end">
                    <Money cents={row.refundCents} negative />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="bg-card rounded-lg border p-4 print:border-black">
        <h2 className="font-semibold">{t("onlineHeading")}</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("onlineSummary", { count: report.online.count })} · <Money cents={report.online.totalCents} />
        </p>
        <p className="text-muted-foreground mt-1 text-xs">{t("onlineHint")}</p>
      </section>
    </div>
  );
}
