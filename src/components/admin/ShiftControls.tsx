"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BanknoteArrowDownIcon, ClockIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { useRouter } from "@/i18n/navigation";
import { endShift, recordWithdrawal, startShift, type ShiftErrorCode } from "@/server/actions/admin/shifts";
import { parseShekels } from "@/lib/finance";
import { cn } from "@/lib/utils";

export type OpenShiftInfo = {
  id: string;
  number: number;
  holder: string | null;
  openedAtLabel: string;
  isMine: boolean;
};

function Money({ cents, className }: { cents: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {formatPriceCents(cents)}
    </span>
  );
}

type EndResult = { expectedCashCents: number; countedCashCents: number; differenceCents: number };

/**
 * The shift strip: who has the drawer, with Start shift / End shift. The
 * count at the end is blind: what the drawer should hold is shown only
 * after the counted amount is saved.
 */
export function ShiftControls({
  shift,
  canEnd,
  suggestedOpeningCents,
  className,
}: {
  shift: OpenShiftInfo | null;
  /** The person on the shift, or an admin. */
  canEnd: boolean;
  /** The last count, to start the next shift from. */
  suggestedOpeningCents: number | null;
  className?: string;
}) {
  const t = useTranslations("AdminShift");
  const router = useRouter();
  const [dialog, setDialog] = useState<"start" | "end" | "withdraw" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EndResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function errorText(code: ShiftErrorCode): string {
    return t(
      code === "alreadyOpen"
        ? "errorAlreadyOpen"
        : code === "notYours"
          ? "errorNotYours"
          : code === "alreadyClosed"
            ? "errorAlreadyClosed"
            : code === "noShift"
              ? "errorNoShift"
              : code === "notAllowed"
                ? "errorNotAllowed"
                : "errorInvalid"
    );
  }

  function open(kind: "start" | "end" | "withdraw") {
    setAmount(kind === "start" && suggestedOpeningCents !== null ? (suggestedOpeningCents / 100).toFixed(2) : "");
    setNote("");
    setError(null);
    setResult(null);
    setDialog(kind);
  }

  function close() {
    setDialog(null);
    if (result) router.refresh();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseShekels(amount);
    if (cents === null || (dialog === "withdraw" && cents <= 0)) return setError(t("errorAmount"));
    setError(null);
    startTransition(async () => {
      if (dialog === "withdraw") {
        const res = await recordWithdrawal({ amountCents: cents, note: note || undefined });
        if (!res.success) return setError(errorText(res.code));
        setDialog(null);
        router.refresh();
        return;
      }
      if (dialog === "start") {
        const res = await startShift({ openingCashCents: cents });
        if (!res.success) return setError(errorText(res.code));
        setDialog(null);
        router.refresh();
        return;
      }
      if (!shift) return;
      const res = await endShift({ shiftId: shift.id, countedCashCents: cents, note: note || undefined });
      if (!res.success) return setError(errorText(res.code));
      setResult(res);
    });
  }

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-sm",
          shift ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900",
          className
        )}
      >
        <ClockIcon className="size-4 shrink-0" aria-hidden="true" />
        {shift ? (
          <span>
            {t("openStatus", { number: shift.number, name: shift.holder ?? "—", time: shift.openedAtLabel })}
          </span>
        ) : (
          <span>{t("noneOpen")}</span>
        )}
        <span className="ms-auto" />
        {shift && (
          <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => open("withdraw")}>
            <BanknoteArrowDownIcon className="size-4" aria-hidden="true" />
            {t("withdraw")}
          </Button>
        )}
        {shift ? (
          canEnd ? (
            <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => open("end")}>
              {t("end")}
            </Button>
          ) : (
            <span className="text-xs">{t("askToEnd")}</span>
          )
        ) : (
          <Button type="button" size="sm" onClick={() => open("start")}>
            {t("start")}
          </Button>
        )}
      </div>

      <Dialog open={dialog !== null} onOpenChange={(next) => !next && close()}>
        <DialogContent>
          {result ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("endedTitle")}</DialogTitle>
              </DialogHeader>
              <dl className="space-y-2 text-base">
                <div className="flex justify-between">
                  <dt>{t("counted")}</dt>
                  <dd>
                    <Money cents={result.countedCashCents} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>{t("expected")}</dt>
                  <dd>
                    <Money cents={result.expectedCashCents} />
                  </dd>
                </div>
                <div
                  className={cn(
                    "flex justify-between rounded-md px-2 py-1 font-semibold",
                    result.differenceCents === 0
                      ? "bg-green-50 text-green-900"
                      : result.differenceCents < 0
                        ? "bg-red-50 text-red-800"
                        : "bg-amber-50 text-amber-900"
                  )}
                >
                  <dt>
                    {result.differenceCents === 0
                      ? t("balanced")
                      : result.differenceCents < 0
                        ? t("short")
                        : t("over")}
                  </dt>
                  <dd>
                    <Money cents={Math.abs(result.differenceCents)} />
                  </dd>
                </div>
              </dl>
              <DialogFooter>
                <Button type="button" onClick={close}>
                  {t("done")}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>
                  {dialog === "start" ? t("startTitle") : dialog === "withdraw" ? t("withdrawTitle") : t("endTitle")}
                </DialogTitle>
                <DialogDescription>
                  {dialog === "start"
                    ? t("startHint")
                    : dialog === "withdraw"
                      ? t("withdrawHint", { number: shift?.number ?? 0 })
                      : t("endHint")}
                </DialogDescription>
              </DialogHeader>
              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  {dialog === "start" ? t("openingCash") : dialog === "withdraw" ? t("withdrawAmount") : t("countedCash")}
                </span>
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  autoFocus
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-12 text-lg"
                />
              </label>
              {(dialog === "end" || dialog === "withdraw") && (
                <label className="block space-y-1">
                  <span className="text-sm font-medium">{dialog === "withdraw" ? t("withdrawNote") : t("note")}</span>
                  <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={dialog === "withdraw" ? 300 : 500}
                  />
                </label>
              )}
              {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {dialog === "start" ? t("start") : dialog === "withdraw" ? t("withdrawSave") : t("saveCount")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
