"use client";

import { useRouter } from "@/i18n/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import {
  deleteExpense,
  deletePurchase,
  deleteSupplier,
  deleteSupplierPayment,
  type FinanceResult,
} from "@/server/actions/admin/finance";
import { financeErrorKey } from "./shared";

const ACTIONS: Record<
  "expense" | "payment" | "purchase" | "supplier",
  (id: string) => Promise<FinanceResult>
> = {
  expense: deleteExpense,
  payment: deleteSupplierPayment,
  purchase: deletePurchase,
  supplier: deleteSupplier,
};

/** Delete button with a confirmation, for expenses, payments, purchases and suppliers. */
export function DeleteFinanceRecordButton({
  kind,
  id,
  afterDeleteHref,
  label,
}: {
  kind: keyof typeof ACTIONS;
  id: string;
  /** Where to go once deleted (detail pages); otherwise the page refreshes. */
  afterDeleteHref?: string;
  /** Show a text button instead of the icon. */
  label?: string;
}) {
  const t = useTranslations("AdminFinance");
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    const confirmed = await confirm({
      title: t(`deleteTitle_${kind}`),
      description: t(`deleteDescription_${kind}`),
      confirmLabel: t("deleteConfirm"),
      variant: "destructive",
    });
    if (!confirmed) return;
    setError(null);
    startTransition(async () => {
      const result = await ACTIONS[kind](id);
      if (!result.success) {
        setError(t(financeErrorKey(result.code)));
        return;
      }
      if (afterDeleteHref) router.push(afterDeleteHref);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-end gap-2">
      {error && <span className="text-destructive text-sm">{error}</span>}
      {label ? (
        <Button type="button" variant="outline" className="text-destructive" disabled={isPending} onClick={handleDelete}>
          {label}
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-destructive"
          disabled={isPending}
          onClick={handleDelete}
          aria-label={t("delete")}
        >
          <Trash2Icon className="size-4" />
        </Button>
      )}
    </div>
  );
}
