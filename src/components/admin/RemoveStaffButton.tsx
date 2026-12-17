"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import { removeStaffAccess } from "@/server/actions/admin/staff";
import { staffErrorMessage } from "./staffErrors";

export function RemoveStaffButton({ userId, name }: { userId: string; name: string }) {
  const t = useTranslations("AdminStaff");
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    const confirmed = await confirm({
      title: t("removeConfirmTitle", { name }),
      description: t("removeConfirmDescription"),
      confirmLabel: t("remove"),
      cancelLabel: t("cancel"),
      variant: "destructive",
    });
    if (!confirmed) return;
    setError(null);
    startTransition(async () => {
      const result = await removeStaffAccess({ userId });
      if (result.success) router.refresh();
      else setError(staffErrorMessage(t, result.code));
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={handleClick}>
        {t("remove")}
      </Button>
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}
