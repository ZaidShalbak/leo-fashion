"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateStoreSettings } from "@/server/actions/admin/settings";

/** The highest discount % staff may give at the counter (StoreSettings). */
export function StaffDiscountLimitForm({ initialPercent }: { initialPercent: number }) {
  const t = useTranslations("AdminStaff");
  const router = useRouter();
  const [value, setValue] = useState(String(initialPercent));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const percent = Number(value);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      setMessage({ ok: false, text: t("limitInvalid") });
      return;
    }
    startTransition(async () => {
      const result = await updateStoreSettings({ posMaxStaffDiscountPercent: percent });
      if (result.success) {
        setMessage({ ok: true, text: t("limitSaved") });
        router.refresh();
      } else {
        setMessage({ ok: false, text: t("limitInvalid") });
      }
    });
  }

  return (
    <form onSubmit={submit} className="bg-card space-y-3 rounded-lg border p-4">
      <div>
        <Label htmlFor="staff-discount-limit" className="font-medium">
          {t("limitLabel")}
        </Label>
        <p className="text-muted-foreground text-sm">{t("limitHint")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1" dir="ltr">
          <Input
            id="staff-discount-limit"
            type="number"
            min={0}
            max={100}
            step={1}
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-24"
          />
          <span>%</span>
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
