"use client";

import { HelpButton } from "@/components/admin/help/HelpButton";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  BanknoteIcon,
  CheckCircle2Icon,
  CreditCardIcon,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  ScanBarcodeIcon,
} from "lucide-react";

import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { refundCentsFor } from "@/lib/returns";
import { splitReturnValue } from "@/lib/credit";
import {
  createReturn,
  findSaleForReturn,
  type ReturnableSale,
  type ReturnErrorCode,
} from "@/server/actions/admin/returns";
import { cn } from "@/lib/utils";

function Price({ cents, className }: { cents: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {formatPriceCents(cents)}
    </span>
  );
}

type Selection = Record<string, { quantity: number; restock: boolean }>;

/**
 * The counter's returns screen: scan the receipt (or type its number),
 * pick what's coming back, refund. The refund shown is a preview from the
 * same maths createReturn runs on the server, which recomputes it from
 * the order itself.
 */
export function ReturnsScreen({ locale, staffName }: { locale: string; staffName: string }) {
  const t = useTranslations("PosReturns");
  const scanRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [sale, setSale] = useState<ReturnableSale | null>(null);
  const [selection, setSelection] = useState<Selection>({});
  const [refundMethod, setRefundMethod] = useState<"cash" | "card">("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    refundCents: number;
    debtReducedCents: number;
    orderId: string;
    inStore: boolean;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    scanRef.current?.focus();
  }, []);

  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Hebron",
      }),
    [locale]
  );

  function errorText(code: ReturnErrorCode): string {
    switch (code) {
      case "notFound":
        return t("errorNotFound");
      case "notDelivered":
        return t("errorNotDelivered");
      case "windowExpired":
        return t("errorWindowExpired", { days: sale?.windowDays ?? 0 });
      case "tooMany":
        return t("errorTooMany");
      default:
        return t("errorInvalid");
    }
  }

  function lookUp(e: React.FormEvent) {
    e.preventDefault();
    const value = code.trim();
    if (!value) return;
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await findSaleForReturn(value);
      setCode("");
      if (!result.success) {
        setSale(null);
        setError(result.code === "notFound" ? t("errorNotFound") : t("errorInvalidCode"));
        return;
      }
      setSale(result.sale);
      setSelection({});
      setNote("");
      setRefundMethod(result.sale.paymentMethod === "card" ? "card" : "cash");
    });
  }

  function setQuantity(line: ReturnableSale["lines"][number], quantity: number) {
    const available = line.quantity - line.returnedQuantity;
    const next = Math.max(0, Math.min(available, quantity));
    setSelection((current) => {
      const copy = { ...current };
      if (next === 0) delete copy[line.orderItemId];
      else copy[line.orderItemId] = { quantity: next, restock: current[line.orderItemId]?.restock ?? line.canRestock };
      return copy;
    });
  }

  function toggleRestock(orderItemId: string) {
    setSelection((current) => {
      const entry = current[orderItemId];
      if (!entry) return current;
      return { ...current, [orderItemId]: { ...entry, restock: !entry.restock } };
    });
  }

  const refundCents = useMemo(() => {
    if (!sale) return 0;
    return sale.lines.reduce((sum, line) => {
      const chosen = selection[line.orderItemId];
      return chosen
        ? sum + refundCentsFor(line.netCents, line.quantity, line.returnedQuantity, chosen.quantity)
        : sum;
    }, 0);
  }, [sale, selection]);

  // On a credit sale, what comes back is taken off what's owed first.
  const split = splitReturnValue(refundCents, sale?.creditBalanceCents ?? 0);

  const chosenLines = Object.entries(selection);
  const canSubmit = !!sale && sale.withinWindow && chosenLines.length > 0 && !isPending;

  function submit() {
    if (!sale || !canSubmit) return;
    setError(null);
    startTransition(async () => {
      const result = await createReturn({
        orderId: sale.orderId,
        lines: chosenLines.map(([orderItemId, value]) => ({ orderItemId, ...value })),
        refundMethod,
        note: note || undefined,
      });
      if (!result.success) {
        setError(errorText(result.code));
        return;
      }
      setDone({
        refundCents: result.paidOutCents,
        debtReducedCents: result.debtReducedCents,
        orderId: sale.orderId,
        inStore: sale.channel === "in_store",
      });
      setSale(null);
      setSelection({});
      scanRef.current?.focus();
    });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-background flex flex-wrap items-center gap-4 border-b px-4 py-2">
        <span dir="ltr" className="text-lg font-bold tracking-widest">
          LEO FASHION
        </span>
        <span className="text-muted-foreground">{t("heading")}</span>
        <span className="text-muted-foreground ms-auto text-sm">{t("staff", { name: staffName })}</span>
        <HelpButton />
        <Button asChild variant="outline" size="sm">
          <Link href="/pos">{t("backToSale")}</Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/day-report">{t("dayReport")}</Link>
        </Button>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        <form onSubmit={lookUp} className="bg-background flex gap-2 rounded-lg border p-3">
          <div className="relative flex-1">
            <ScanBarcodeIcon className="text-muted-foreground absolute start-3 top-1/2 size-5 -translate-y-1/2" />
            <Input
              ref={scanRef}
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t("scanPlaceholder")}
              aria-label={t("scanPlaceholder")}
              className="h-12 ps-10 text-lg"
              autoComplete="off"
            />
          </div>
          <Button type="submit" className="h-12 px-6 text-base" disabled={isPending || !code.trim()}>
            {t("find")}
          </Button>
        </form>
        <p className="text-muted-foreground -mt-2 text-sm">{t("scanHint")}</p>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-800">
            {error}
          </p>
        )}

        {done && (
          <div role="status" className="space-y-3 rounded-lg border border-green-300 bg-green-50 p-4 text-green-900">
            <p className="flex items-center gap-2 text-lg font-semibold">
              <CheckCircle2Icon className="size-6" /> {t("doneTitle")}
            </p>
            {done.debtReducedCents > 0 && (
              <p className="text-lg font-semibold">
                {t("doneDebtReduced")} <Price cents={done.debtReducedCents} />
              </p>
            )}
            <p className="text-2xl font-bold">
              {t("doneRefund")} <Price cents={done.refundCents} />
            </p>
            <p className="text-sm">{t("doneStock")}</p>
            {done.inStore && (
              <Button
                type="button"
                variant="outline"
                onClick={() => window.open(`/${locale}/pos/receipt/${done.orderId}?print=1`, "_blank", "noopener")}
              >
                <PrinterIcon /> {t("printReceipt")}
              </Button>
            )}
          </div>
        )}

        {sale && (
          <section className="bg-background space-y-4 rounded-lg border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {sale.channel === "in_store"
                  ? t("receiptTitle", { number: sale.label })
                  : t("onlineTitle", { number: sale.label })}
              </h2>
              <span className="text-muted-foreground text-sm">
                {dateFormat.format(new Date(sale.createdAt))}
                {sale.customerName ? ` · ${sale.customerName}` : ""}
                {sale.discountPercent ? ` · ${t("discountWas", { percent: sale.discountPercent })}` : ""}
              </span>
            </div>

            {!sale.withinWindow && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                {t("errorWindowExpired", { days: sale.windowDays ?? 0 })}
              </p>
            )}

            <ul className="divide-y">
              {sale.lines.map((line) => {
                const available = line.quantity - line.returnedQuantity;
                const chosen = selection[line.orderItemId];
                const unitHint = refundCentsFor(line.netCents, line.quantity, line.returnedQuantity, 1);
                return (
                  <li key={line.orderItemId} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">{line.title}</p>
                      <p className="text-muted-foreground text-sm">
                        {line.size} · {line.color} · {t("bought", { count: line.quantity })}
                        {line.returnedQuantity > 0 && ` · ${t("alreadyReturned", { count: line.returnedQuantity })}`}
                      </p>
                      {available > 0 && (
                        <p className="text-muted-foreground text-sm">
                          {t("paidEach")} <Price cents={unitHint} />
                        </p>
                      )}
                    </div>
                    {available === 0 ? (
                      <span className="text-muted-foreground text-sm">{t("allReturned")}</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-11"
                          aria-label={t("less")}
                          disabled={!chosen}
                          onClick={() => setQuantity(line, (chosen?.quantity ?? 0) - 1)}
                        >
                          <MinusIcon />
                        </Button>
                        <span className="w-8 text-center text-lg font-semibold tabular-nums">
                          {chosen?.quantity ?? 0}
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-11"
                          aria-label={t("more")}
                          disabled={(chosen?.quantity ?? 0) >= available || !sale.withinWindow}
                          onClick={() => setQuantity(line, (chosen?.quantity ?? 0) + 1)}
                        >
                          <PlusIcon />
                        </Button>
                      </div>
                    )}
                    {chosen && (
                      <label className="flex w-full items-center gap-2 text-sm sm:w-auto">
                        <input
                          type="checkbox"
                          className="size-5"
                          checked={!chosen.restock}
                          disabled={!line.canRestock}
                          onChange={() => toggleRestock(line.orderItemId)}
                        />
                        {line.canRestock ? t("damaged") : t("cannotRestock")}
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">{t("refundMethod")}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={refundMethod === "cash" ? "default" : "outline"}
                  className="h-12 text-base"
                  onClick={() => setRefundMethod("cash")}
                >
                  <BanknoteIcon /> {t("cash")}
                </Button>
                <Button
                  type="button"
                  variant={refundMethod === "card" ? "default" : "outline"}
                  className="h-12 text-base"
                  onClick={() => setRefundMethod("card")}
                >
                  <CreditCardIcon /> {t("card")}
                </Button>
              </div>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("notePlaceholder")}
                aria-label={t("notePlaceholder")}
                maxLength={500}
              />
              {sale.creditBalanceCents !== null && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  {t("creditSaleNote", { owed: formatPriceCents(sale.creditBalanceCents) })}
                </p>
              )}
              {split.debtReducedCents > 0 && (
                <div className="flex items-center justify-between font-semibold">
                  <span>{t("offDebt")}</span>
                  <Price cents={split.debtReducedCents} />
                </div>
              )}
              <div className="flex items-center justify-between text-xl font-bold">
                <span>{t("refundTotal")}</span>
                <Price cents={split.paidOutCents} />
              </div>
              <Button
                type="button"
                className="h-14 w-full bg-green-700 text-lg hover:bg-green-800"
                disabled={!canSubmit}
                onClick={submit}
              >
                {t("confirm")}
              </Button>
              <p className="text-muted-foreground text-sm">{t("exchangeHint")}</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
