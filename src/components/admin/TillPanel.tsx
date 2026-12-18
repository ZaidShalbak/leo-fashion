"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { closeTill, openTill, type TillErrorCode } from "@/server/actions/admin/till";
import { cn } from "@/lib/utils";

function Price({ cents, className }: { cents: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {formatPriceCents(cents)}
    </span>
  );
}

/** "123.5" → 12350 agorot; null when it isn't a non-negative amount. */
function parseShekels(value: string): number | null {
  const normalized = value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export type TillState = {
  openingCashCents: number;
  openedBy: string | null;
  countedCashCents: number | null;
  expectedCashCents: number | null;
  closedBy: string | null;
  closedAt: string | null;
  note: string | null;
} | null;

/**
 * Opening cash and the closing count for one shop day. The expected cash
 * shown while open is live (opening + cash sales − cash refunds so far);
 * after closing it's the amount frozen at closing time.
 */
export function TillPanel({
  date,
  till,
  cashNetCents,
  isAdmin,
  canEdit,
  closedAtLabel,
}: {
  date: string;
  till: TillState;
  /** Cash sales − cash refunds for the day, live. */
  cashNetCents: number;
  isAdmin: boolean;
  /** Staff can only work on today's till. */
  canEdit: boolean;
  closedAtLabel: string | null;
}) {
  const t = useTranslations("AdminDayReport");
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reclosing, setReclosing] = useState(false);
  const [isPending, startTransition] = useTransition();

  function errorText(code: TillErrorCode): string {
    return t(
      code === "notToday"
        ? "errorNotToday"
        : code === "notOpen"
          ? "errorNotOpen"
          : code === "alreadyClosed"
            ? "errorAlreadyClosed"
            : "errorInvalid"
    );
  }

  function run(action: () => Promise<{ success: true } | { success: false; code: TillErrorCode }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        setError(errorText(result.code));
        return;
      }
      setAmount("");
      setNote("");
      setReclosing(false);
      router.refresh();
    });
  }

  function submitOpen(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseShekels(amount);
    if (cents === null) return setError(t("errorAmount"));
    run(() => openTill({ date, openingCashCents: cents }));
  }

  function submitClose(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseShekels(amount);
    if (cents === null) return setError(t("errorAmount"));
    run(() => closeTill({ date, countedCashCents: cents, note: note || undefined }));
  }

  const amountInput = (label: string) => (
    <Input
      dir="ltr"
      inputMode="decimal"
      required
      value={amount}
      onChange={(e) => setAmount(e.target.value)}
      placeholder="0.00"
      aria-label={label}
      className="h-11 w-36 text-lg"
    />
  );

  const liveExpected = till ? till.openingCashCents + cashNetCents : null;
  const closed = !!till?.closedAt;
  const showCloseForm = canEdit && till && (!closed || (isAdmin && reclosing));

  return (
    <section className="bg-card space-y-4 rounded-lg border p-4 print:border-black">
      <h2 className="text-lg font-semibold">{t("tillHeading")}</h2>

      {!till && (
        <>
          <p className="text-muted-foreground text-sm">{t("tillNotOpen")}</p>
          {canEdit && (
            <form onSubmit={submitOpen} className="flex flex-wrap items-end gap-3 print:hidden">
              <label className="space-y-1 text-sm font-medium">
                <span className="block">{t("openingCash")}</span>
                {amountInput(t("openingCash"))}
              </label>
              <Button type="submit" className="h-11" disabled={isPending}>
                {t("openTill")}
              </Button>
            </form>
          )}
        </>
      )}

      {till && (
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          <dt>{t("openingCash")}</dt>
          <dd>
            <Price cents={till.openingCashCents} />
          </dd>
          <dt>{t("cashNet")}</dt>
          <dd>
            <Price cents={cashNetCents} />
          </dd>
          <dt className="font-semibold">{closed ? t("expectedAtClose") : t("expectedNow")}</dt>
          <dd className="font-semibold">
            <Price cents={closed ? (till.expectedCashCents ?? 0) : (liveExpected ?? 0)} />
          </dd>
          {closed && till.countedCashCents !== null && till.expectedCashCents !== null && (
            <>
              <dt className="font-semibold">{t("counted")}</dt>
              <dd className="font-semibold">
                <Price cents={till.countedCashCents} />
              </dd>
              <dt>{t("difference")}</dt>
              <dd
                className={cn(
                  "font-bold",
                  till.countedCashCents === till.expectedCashCents
                    ? "text-green-700"
                    : "text-red-700"
                )}
              >
                {till.countedCashCents === till.expectedCashCents ? (
                  t("balanced")
                ) : (
                  <>
                    {till.countedCashCents > till.expectedCashCents ? t("over") : t("short")}{" "}
                    <Price cents={Math.abs(till.countedCashCents - till.expectedCashCents)} />
                  </>
                )}
              </dd>
            </>
          )}
        </dl>
      )}

      {till?.openedBy && <p className="text-muted-foreground text-sm">{t("openedBy", { name: till.openedBy })}</p>}
      {closed && (
        <p className="text-muted-foreground text-sm">
          {t("closedBy", { name: till?.closedBy ?? "—", time: closedAtLabel ?? "" })}
          {till?.note ? ` · ${till.note}` : ""}
        </p>
      )}
      {closed && liveExpected !== null && till?.expectedCashCents !== liveExpected && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t("changedAfterClose")} <Price cents={liveExpected} />
        </p>
      )}

      {showCloseForm && (
        <form onSubmit={submitClose} className="flex flex-wrap items-end gap-3 print:hidden">
          <label className="space-y-1 text-sm font-medium">
            <span className="block">{t("countedCash")}</span>
            {amountInput(t("countedCash"))}
          </label>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("notePlaceholder")}
            aria-label={t("notePlaceholder")}
            maxLength={500}
            className="h-11 w-56"
          />
          <Button type="submit" className="h-11" disabled={isPending}>
            {t("closeTill")}
          </Button>
        </form>
      )}
      {closed && isAdmin && canEdit && !reclosing && (
        <Button type="button" variant="outline" className="print:hidden" onClick={() => setReclosing(true)}>
          {t("recount")}
        </Button>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
