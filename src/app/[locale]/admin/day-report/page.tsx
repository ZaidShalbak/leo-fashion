import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { getDayReport } from "@/server/dayReport";
import { businessDateOf, isBusinessDate, SHOP_TIME_ZONE } from "@/lib/businessDay";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { ReceiptActions } from "@/components/pos/ReceiptActions";
import { ShiftControls } from "@/components/admin/ShiftControls";
import { getSalesOutsideShifts, getShiftsForDate, getWithdrawalsForDate } from "@/server/shifts";
import { DeleteWithdrawalButton, ShiftRowActions } from "@/components/admin/ShiftRowActions";
import { getShiftControlsProps } from "@/server/shiftInfo";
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

  const [report, shifts, outside, withdrawals, shiftControls] = await Promise.all([
    getDayReport(date),
    getShiftsForDate(date),
    getSalesOutsideShifts(date),
    getWithdrawalsForDate(date),
    date === today ? getShiftControlsProps(user, locale) : null,
  ]);

  const intlLocale = locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB";
  const dateLabel = new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  // 24-hour times: an Arabic "م"/"ص" marker scrambles a "from – to" range.
  const timeLabel = (instant: Date) =>
    new Intl.DateTimeFormat(intlLocale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: SHOP_TIME_ZONE,
    }).format(instant);

  const rows: { label: string; cents: number; count?: number; negative?: boolean; strong?: boolean }[] = [
    { label: t("salesCash"), cents: report.inStore.cash.cents, count: report.inStore.cash.count },
    { label: t("salesCard"), cents: report.inStore.card.cents, count: report.inStore.card.count },
    ...(report.inStore.credit.count > 0
      ? [{ label: t("salesCredit"), cents: report.inStore.credit.cents, count: report.inStore.credit.count }]
      : []),
    { label: t("refundsCash"), cents: report.returns.cash.cents, count: report.returns.cash.count, negative: true },
    { label: t("refundsCard"), cents: report.returns.card.cents, count: report.returns.card.count, negative: true },
    ...(report.returns.debtReducedCents > 0
      ? [{ label: t("returnsOffDebts"), cents: report.returns.debtReducedCents, negative: true }]
      : []),
    { label: t("net"), cents: report.netCents, strong: true },
    ...(report.creditPayments.cash.count > 0
      ? [
          {
            label: t("creditPaidCash"),
            cents: report.creditPayments.cash.cents,
            count: report.creditPayments.cash.count,
          },
        ]
      : []),
    ...(report.creditPayments.card.count > 0
      ? [
          {
            label: t("creditPaidCard"),
            cents: report.creditPayments.card.cents,
            count: report.creditPayments.card.count,
          },
        ]
      : []),
    ...(report.cashOut.expensesCents > 0
      ? [{ label: t("cashOutExpenses"), cents: report.cashOut.expensesCents, negative: true }]
      : []),
    ...(report.cashOut.suppliersCents > 0
      ? [{ label: t("cashOutSuppliers"), cents: report.cashOut.suppliersCents, negative: true }]
      : []),
    ...(report.withdrawalsCents > 0
      ? [{ label: t("withdrawals"), cents: report.withdrawalsCents, negative: true }]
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

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("shiftsHeading")}</h2>
        {shiftControls && <ShiftControls {...shiftControls} className="rounded-md print:hidden" />}
        {shifts.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noShifts")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("shiftColumn")}</TableHead>
                <TableHead>{t("shiftTime")}</TableHead>
                <TableHead className="text-end">{t("shiftOpening")}</TableHead>
                <TableHead className="text-end">{t("shiftCashIn")}</TableHead>
                <TableHead className="text-end">{t("shiftCashOut")}</TableHead>
                <TableHead className="text-end">{t("shiftExpected")}</TableHead>
                <TableHead className="text-end">{t("shiftCounted")}</TableHead>
                <TableHead className="text-end">{t("shiftDifference")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shifts.map((shift) => {
                const difference =
                  shift.countedCashCents === null ? null : shift.countedCashCents - shift.expectedCashCents;
                const cashOut =
                  shift.figures.refunds.cash.cents + shift.figures.cashOutCents + shift.figures.withdrawals.cents;
                return (
                  <TableRow key={shift.id}>
                    <TableCell>
                      <p className="font-medium">
                        {t("shiftName", { number: shift.number })} · {shift.holder ?? t("unknownStaff")}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {t("shiftSales", { count: shift.figures.sales.count })} ·{" "}
                        {t("shiftCard")}{" "}
                        <Money cents={shift.figures.sales.card.cents + shift.figures.creditPayments.card.cents} />
                        {shift.figures.withdrawals.cents > 0 && (
                          <>
                            {" "}
                            · {t("shiftWithdrawn")} <Money cents={shift.figures.withdrawals.cents} />
                          </>
                        )}
                        {shift.figures.sales.credit.count > 0 && (
                          <>
                            {" "}
                            · {t("shiftCredit")} <Money cents={shift.figures.sales.credit.cents} />
                          </>
                        )}
                      </p>
                      {shift.note && <p className="text-muted-foreground text-xs">“{shift.note}”</p>}
                      {isAdmin && shift.closedAt && (
                        <ShiftRowActions
                          shiftId={shift.id}
                          number={shift.number}
                          countedCashCents={shift.countedCashCents}
                        />
                      )}
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      <span dir="ltr">
                        {timeLabel(shift.openedAt)} – {shift.closedAt ? timeLabel(shift.closedAt) : t("shiftNow")}
                      </span>
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={shift.openingCashCents} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={shift.figures.sales.cash.cents + shift.figures.creditPayments.cash.cents} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={cashOut} negative />
                    </TableCell>
                    <TableCell className="text-end">
                      <Money cents={shift.expectedCashCents} />
                    </TableCell>
                    <TableCell className="text-end">
                      {shift.countedCashCents === null ? (
                        <span className="text-muted-foreground text-sm">{t("shiftStillOpen")}</span>
                      ) : (
                        <Money cents={shift.countedCashCents} />
                      )}
                    </TableCell>
                    <TableCell
                      className={
                        difference === null
                          ? "text-end"
                          : difference === 0
                            ? "text-end font-semibold text-green-700"
                            : difference < 0
                              ? "text-end font-semibold text-red-700"
                              : "text-end font-semibold text-amber-700"
                      }
                    >
                      {difference === null ? "—" : <Money cents={difference} />}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {withdrawals.length > 0 && (
          <div className="bg-card rounded-lg border p-3 print:border-black">
            <h3 className="font-semibold">{t("withdrawalsHeading")}</h3>
            <p className="text-muted-foreground text-xs">{t("withdrawalsHint")}</p>
            <ul className="mt-2 divide-y text-sm">
              {withdrawals.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span dir="ltr" className="text-muted-foreground tabular-nums">
                    {timeLabel(w.createdAt)}
                  </span>
                  <Money cents={w.amountCents} />
                  <span>{w.note ?? ""}</span>
                  <span className="text-muted-foreground text-xs">
                    {t("withdrawalBy", { name: w.recordedBy ?? t("unknownStaff") })}
                  </span>
                  {isAdmin && (
                    <span className="ms-auto">
                      <DeleteWithdrawalButton withdrawalId={w.id} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {outside.count > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t("salesOutsideShifts", { count: outside.count })} <Money cents={outside.cents} />
          </p>
        )}
      </section>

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
