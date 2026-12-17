"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { addStaffMember } from "@/server/actions/admin/staff";
import { staffErrorMessage } from "./staffErrors";

/** Creates a staff sign-in, or promotes an existing customer account to staff. */
export function AddStaffForm() {
  const t = useTranslations("AdminStaff");
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await addStaffMember({ name, email, password });
      if (result.success) {
        setMessage({ ok: true, text: result.promoted ? t("addedPromoted") : t("added") });
        setName("");
        setEmail("");
        setPassword("");
        router.refresh();
      } else {
        setMessage({ ok: false, text: staffErrorMessage(t, result.code) });
      }
    });
  }

  return (
    <form onSubmit={submit} className="bg-card space-y-4 rounded-lg border p-4">
      <div>
        <h2 className="font-medium">{t("addHeading")}</h2>
        <p className="text-muted-foreground text-sm">{t("addHint")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="staff-name">{t("name")}</Label>
          <Input id="staff-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="staff-email">{t("email")}</Label>
          <Input
            id="staff-email"
            type="email"
            dir="ltr"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="staff-password">{t("password")}</Label>
          <PasswordInput
            id="staff-password"
            dir="ltr"
            required
            minLength={8}
            autoComplete="new-password"
            toggleAriaLabel={{ show: t("showPassword"), hide: t("hidePassword") }}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? t("adding") : t("add")}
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
