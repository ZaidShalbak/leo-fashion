"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";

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
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import { useRouter } from "@/i18n/navigation";
import { deleteWithdrawal, endShift, recordWithdrawal } from "@/server/actions/admin/shifts";
import { parseShekels } from "@/lib/finance";

/**
 * Owner's corrections on an ended shift in the day report: count again,
 * or add cash that was taken out during it but not recorded then.
 */
export function ShiftRowActions({
  shiftId,
  number,
  countedCashCents,
}: {
  shiftId: string;
  number: number;
  countedCashCents: number | null;
}) {
  const t = useTranslations("AdminShift");
  const router = useRouter();
  const [dialog, setDialog] = useState<"recount" | "withdraw" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function open(kind: "recount" | "withdraw") {
    setAmount(kind === "recount" && countedCashCents !== null ? (countedCashCents / 100).toFixed(2) : "");
    setNote("");
    setError(null);
    setDialog(kind);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseShekels(amount);
    if (cents === null || (dialog === "withdraw" && cents <= 0)) return setError(t("errorAmount"));
    setError(null);
    startTransition(async () => {
      const res =
        dialog === "withdraw"
          ? await recordWithdrawal({ amountCents: cents, note: note || undefined, shiftId })
          : await endShift({ shiftId, countedCashCents: cents, note: note || undefined });
      if (!res.success) return setError(t("errorInvalid"));
      setDialog(null);
      router.refresh();
    });
  }

  return (
    <div className="mt-1 flex flex-wrap gap-x-3 print:hidden">
      <button type="button" className="text-primary text-xs underline" onClick={() => open("recount")}>
        {t("recount")}
      </button>
      <button type="button" className="text-primary text-xs underline" onClick={() => open("withdraw")}>
        {t("addWithdrawal")}
      </button>

      <Dialog open={dialog !== null} onOpenChange={(next) => !next && setDialog(null)}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {dialog === "withdraw" ? t("withdrawTitle") : t("recountTitle", { number })}
              </DialogTitle>
              <DialogDescription>
                {dialog === "withdraw" ? t("withdrawIntoShiftHint", { number }) : t("recountHint")}
              </DialogDescription>
            </DialogHeader>
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                {dialog === "withdraw" ? t("withdrawAmount") : t("countedCash")}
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
            <label className="block space-y-1">
              <span className="text-sm font-medium">{dialog === "withdraw" ? t("withdrawNote") : t("note")}</span>
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            </label>
            {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={isPending}>
                {dialog === "withdraw" ? t("withdrawSave") : t("saveCount")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Delete a withdrawal recorded by mistake (owner only). */
export function DeleteWithdrawalButton({ withdrawalId }: { withdrawalId: string }) {
  const t = useTranslations("AdminShift");
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();

  async function remove() {
    const ok = await confirm({ title: t("deleteWithdrawalConfirm"), variant: "destructive", confirmLabel: t("delete") });
    if (!ok) return;
    startTransition(async () => {
      await deleteWithdrawal({ withdrawalId });
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={remove}
      className="text-xs text-red-700 underline disabled:opacity-50 print:hidden"
    >
      {t("delete")}
    </button>
  );
}
