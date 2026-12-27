"use client";

import { useRouter } from "@/i18n/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createSupplier, updateSupplier } from "@/server/actions/admin/finance";
import { financeErrorKey } from "./shared";

/** Add a supplier, or edit one when `supplier` is given. */
export function SupplierForm({
  supplier,
}: {
  supplier?: { id: string; name: string; phone: string | null; notes: string | null };
}) {
  const t = useTranslations("AdminFinance");
  const router = useRouter();
  const [name, setName] = useState(supplier?.name ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = supplier
        ? await updateSupplier({ id: supplier.id, name, phone, notes })
        : await createSupplier({ name, phone, notes });
      if (!result.success) {
        setMessage({ error: true, text: t(financeErrorKey(result.code)) });
        return;
      }
      if (supplier) {
        setMessage({ error: false, text: t("saved") });
      } else {
        setName("");
        setPhone("");
        setNotes("");
      }
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="supplier-name">{t("supplierName")}</Label>
        <Input id="supplier-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="supplier-phone">{t("supplierPhone")}</Label>
        <Input
          id="supplier-phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          dir="ltr"
          inputMode="tel"
          maxLength={40}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="supplier-notes">{t("supplierNotes")}</Label>
        <Textarea id="supplier-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} />
      </div>
      {message && (
        <p role="status" className={message.error ? "text-destructive text-sm" : "text-sm text-green-700"}>
          {message.text}
        </p>
      )}
      <Button type="submit" disabled={isPending || !name.trim()}>
        {supplier ? t("saveSupplier") : t("addSupplier")}
      </Button>
    </form>
  );
}
