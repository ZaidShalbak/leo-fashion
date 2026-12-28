"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateStoreSettings } from "@/server/actions/admin/settings";

type Values = {
  pickupEnabled: boolean;
  shopAddress: string;
  shopHours: string;
  shopWhatsApp: string;
  shopMapsUrl: string;
  receiptNote: string;
};

/**
 * Shop details and the pickup switch, saved together. A blank field falls
 * back to the built-in default (shown as the placeholder).
 */
export function ShopSettingsForm({
  initial,
  defaults,
}: {
  initial: Values;
  defaults: { shopAddress: string; shopWhatsApp: string };
}) {
  const t = useTranslations("AdminShop");
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await updateStoreSettings(values);
      if (result.success) {
        setMessage({ ok: true, text: t("saved") });
        router.refresh();
      } else {
        setMessage({ ok: false, text: t("invalid") });
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <label className="bg-card flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-5">
        <span>
          <span className="block text-base font-bold">{t("pickupLabel")}</span>
          <span className="text-muted-foreground block text-sm">{t("pickupHint")}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={values.pickupEnabled}
          onChange={(e) => set("pickupEnabled", e.target.checked)}
          className="relative mt-1 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-gray-300 transition before:absolute before:start-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-white before:transition checked:bg-emerald-600 checked:before:translate-x-5 rtl:checked:before:-translate-x-5"
        />
      </label>

      <div className="bg-card space-y-5 rounded-xl border p-5">
        <div className="space-y-1.5">
          <Label htmlFor="shopAddress">{t("address")}</Label>
          <Input
            id="shopAddress"
            dir="auto"
            value={values.shopAddress}
            placeholder={defaults.shopAddress}
            onChange={(e) => set("shopAddress", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="shopHours">{t("hours")}</Label>
          <Input
            id="shopHours"
            dir="auto"
            value={values.shopHours}
            placeholder={t("hoursPlaceholder")}
            onChange={(e) => set("shopHours", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="shopWhatsApp">{t("whatsApp")}</Label>
          <Input
            id="shopWhatsApp"
            dir="ltr"
            inputMode="tel"
            value={values.shopWhatsApp}
            placeholder={defaults.shopWhatsApp}
            onChange={(e) => set("shopWhatsApp", e.target.value)}
          />
          <p className="text-muted-foreground text-sm">{t("whatsAppHint")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="shopMapsUrl">{t("mapsUrl")}</Label>
          <Input
            id="shopMapsUrl"
            dir="ltr"
            type="url"
            value={values.shopMapsUrl}
            placeholder="https://maps.app.goo.gl/…"
            onChange={(e) => set("shopMapsUrl", e.target.value)}
          />
          <p className="text-muted-foreground text-sm">{t("mapsUrlHint")}</p>
        </div>
      </div>

      <div className="bg-card space-y-1.5 rounded-xl border p-5">
        <Label htmlFor="receiptNote">{t("receiptNote")}</Label>
        <Input
          id="receiptNote"
          dir="auto"
          value={values.receiptNote}
          maxLength={200}
          onChange={(e) => set("receiptNote", e.target.value)}
        />
        <p className="text-muted-foreground text-sm">{t("receiptNoteHint")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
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
