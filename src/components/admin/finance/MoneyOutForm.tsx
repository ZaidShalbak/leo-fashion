"use client";

import { useRouter } from "@/i18n/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createExpense, recordSupplierPayment } from "@/server/actions/admin/finance";
import { parseShekels } from "@/lib/finance";
import { EXPENSE_CATEGORIES, PAYOUT_METHODS } from "@/lib/validators/finance";
import { cn } from "@/lib/utils";
import { financeErrorKey, selectClass } from "./shared";

type Method = (typeof PAYOUT_METHODS)[number];
type Category = (typeof EXPENSE_CATEGORIES)[number];

/** Chips for cash / card / transfer. */
export function MethodChips({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  const t = useTranslations("AdminFinance");
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("method")}>
      {PAYOUT_METHODS.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={cn(
            "min-h-10 rounded-lg border px-4 text-sm font-medium transition",
            value === m ? "border-primary bg-primary/10 text-primary" : "bg-white hover:bg-muted"
          )}
        >
          {t(`method_${m}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * Records money going out: a shop expense, or (with `supplierId`) a
 * payment to a supplier. `canPickDate` is false for staff, who can only
 * record today's expenses.
 */
export function MoneyOutForm({
  supplierId,
  today,
  canPickDate,
}: {
  supplierId?: string;
  today: string;
  canPickDate: boolean;
}) {
  const t = useTranslations("AdminFinance");
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<Category>("other");
  const [method, setMethod] = useState<Method>("cash");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const amountCents = parseShekels(amount);
    if (amountCents === null || amountCents === 0) {
      setMessage({ error: true, text: t("errorAmount") });
      return;
    }
    startTransition(async () => {
      const result = supplierId
        ? await recordSupplierPayment({ supplierId, amountCents, method, paidDate: date, note })
        : await createExpense({ category, amountCents, method, expenseDate: date, note });
      if (!result.success) {
        setMessage({ error: true, text: t(financeErrorKey(result.code)) });
        return;
      }
      setAmount("");
      setNote("");
      setMessage({ error: false, text: supplierId ? t("paymentSaved") : t("expenseSaved") });
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="out-amount">{t("amount")}</Label>
          <Input
            id="out-amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            dir="ltr"
            placeholder="0.00"
            className="text-lg"
            required
          />
        </div>
        {supplierId ? null : (
          <div className="space-y-1.5">
            <Label htmlFor="out-category">{t("category")}</Label>
            <select
              id="out-category"
              className={selectClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`category_${c}`)}
                </option>
              ))}
            </select>
          </div>
        )}
        {canPickDate && (
          <div className="space-y-1.5">
            <Label htmlFor="out-date">{t("date")}</Label>
            <Input
              id="out-date"
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              dir="ltr"
              required
            />
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>{t("method")}</Label>
        <MethodChips value={method} onChange={setMethod} />
        {method === "cash" && <p className="text-muted-foreground text-xs">{t("cashFromTillHint")}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="out-note">{t("note")}</Label>
        <Input id="out-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </div>
      {message && (
        <p role="status" className={message.error ? "text-destructive text-sm" : "text-sm text-green-700"}>
          {message.text}
        </p>
      )}
      <Button type="submit" disabled={isPending}>
        {supplierId ? t("recordPayment") : t("addExpense")}
      </Button>
    </form>
  );
}
