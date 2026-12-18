"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateStoreSettings } from "@/server/actions/admin/settings";

/** How many days after a sale staff may process a return (StoreSettings). */
export function ReturnWindowForm({ initialDays }: { initialDays: number }) {
  const t = useTranslations("AdminStaff");
  const router = useRouter();
  const [value, setValue] = useState(String(initialDays));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const days = Number(value);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      setMessage({ ok: false, text: t("returnWindowInvalid") });
      return;
    }
    startTransition(async () => {
      const result = await updateStoreSettings({ posReturnWindowDays: days });
      if (result.success) {
        setMessage({ ok: true, text: t("returnWindowSaved") });
        router.refresh();
      } else {
        setMessage({ ok: false, text: t("returnWindowInvalid") });
      }
    });
  }

  return (
    <form onSubmit={submit} className="bg-card space-y-3 rounded-lg border p-4">
      <div>
        <Label htmlFor="staff-return-window" className="font-medium">
          {t("returnWindowLabel")}
        </Label>
        <p className="text-muted-foreground text-sm">{t("returnWindowHint")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Input
            id="staff-return-window"
            type="number"
            min={0}
            max={365}
            step={1}
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-24"
            dir="ltr"
          />
          <span>{t("days")}</span>
        </div>
        <Button type="submit" disabled={isPending}>
          {t("save")}
        </Button>
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-green-700" : "text-destructive"}`}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
