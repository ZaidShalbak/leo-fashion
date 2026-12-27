import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { businessDateOf } from "@/lib/businessDay";
import { periodRange, shiftPeriod } from "@/lib/finance";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MoneyOutForm } from "@/components/admin/finance/MoneyOutForm";
import { DeleteFinanceRecordButton } from "@/components/admin/finance/DeleteFinanceRecordButton";
import { formatShopDate, Money } from "@/components/admin/finance/shared";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/expenses">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("expensesHeading") };
}

/**
 * Shop running costs. Staff record and see today's; admins pick a month,
 * see it by category, and can delete entries.
 */
export default async function ExpensesPage({ params, searchParams }: PageProps<"/[locale]/admin/expenses">) {
  const user = await requireStaff();
  const isAdmin = user.role === "admin";
  const { locale } = await params;
  const { month } = await searchParams;
  const t = await getTranslations("AdminFinance");

  const today = businessDateOf(new Date());
  const monthStart =
    isAdmin && typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : today;
  const { from, to } = isAdmin ? periodRange("month", monthStart) : { from: today, to: today };

  const expenses = await db.expense.findMany({
    where: { expenseDate: { gte: from, lte: to } },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    include: { createdBy: { select: { name: true, email: true } } },
  });
  const total = expenses.reduce((sum, e) => sum + e.amountCents, 0);
  const byCategory = new Map<string, number>();
  for (const e of expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amountCents);
  const monthLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${from}T00:00:00Z`));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("expensesHeading")}</h1>
          <p className="text-muted-foreground mt-1">
            {isAdmin ? monthLabel : formatShopDate(today, locale, "full")}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={{ pathname: "/admin/expenses", query: { month: shiftPeriod("month", from, -1).slice(0, 7) } }}>
                {t("previousMonth")}
              </Link>
            </Button>
            <form className="flex items-center gap-2">
              <Input type="month" name="month" defaultValue={from.slice(0, 7)} className="h-8 w-40" dir="ltr" />
              <Button type="submit" size="sm" variant="outline">
                {t("show")}
              </Button>
            </form>
            {to < today && (
              <Button asChild variant="outline" size="sm">
                <Link href={{ pathname: "/admin/expenses", query: { month: shiftPeriod("month", from, 1).slice(0, 7) } }}>
                  {t("nextMonth")}
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="bg-card rounded-xl border p-4">
              <p className="text-muted-foreground text-sm">{t("total")}</p>
              <p className="mt-1 text-2xl font-semibold">
                <Money cents={total} />
              </p>
            </div>
            {[...byCategory.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([category, cents]) => (
                <div key={category} className="bg-card rounded-xl border p-4">
                  <p className="text-muted-foreground text-sm">{t(`category_${category}`)}</p>
                  <p className="mt-1 text-xl font-semibold">
                    <Money cents={cents} />
                  </p>
                </div>
              ))}
          </div>

          <section className="bg-card rounded-xl border">
            {expenses.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center">{t("noExpenses")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("date")}</TableHead>
                    <TableHead>{t("category")}</TableHead>
                    <TableHead className="text-end">{t("amount")}</TableHead>
                    <TableHead className="hidden md:table-cell">{t("recordedByColumn")}</TableHead>
                    {isAdmin && <TableHead />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap">{formatShopDate(e.expenseDate, locale)}</TableCell>
                      <TableCell>
                        <span className="font-medium">{t(`category_${e.category}`)}</span>
                        <span className="text-muted-foreground ms-2 text-xs">{t(`method_${e.method}`)}</span>
                        {e.note && <span className="text-muted-foreground block text-xs">{e.note}</span>}
                      </TableCell>
                      <TableCell className="text-end font-medium">
                        <Money cents={e.amountCents} />
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden md:table-cell">
                        {e.createdBy ? (e.createdBy.name ?? e.createdBy.email) : "—"}
                      </TableCell>
                      {isAdmin && (
                        <TableCell>
                          <DeleteFinanceRecordButton kind="expense" id={e.id} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        </div>

        <section className="bg-card h-fit space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{t("addExpense")}</h2>
          <MoneyOutForm today={today} canPickDate={isAdmin} />
        </section>
      </div>
    </div>
  );
}
