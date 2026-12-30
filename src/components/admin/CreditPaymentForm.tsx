"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { normalizeBarcode } from "@/lib/barcode";
import { recordCreditPayment } from "@/server/actions/admin/credit";

function parseShekels(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Records money a customer brought in towards one credit sale. */
export function CreditPaymentForm({ orderId, balanceCents }: { orderId: string; balanceCents: number }) {
  const t = useTranslations("AdminDebts");
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "card">("cash");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const amountCents = parseShekels(amount);
  const tooMuch = amountCents !== null && amountCents > balanceCents;

  function submit() {
    if (amountCents === null || tooMuch) return;
    startTransition(async () => {
      const result = await recordCreditPayment({ orderId, amountCents, method });
      if (result.success) {
        setAmount("");
        setMessage({
          tone: "ok",
          text:
            result.balanceCents === 0
              ? t("paidInFull")
              : t("paymentSaved", { amount: formatPriceCents(result.balanceCents) }),
        });
        router.refresh();
        return;
      }
      setMessage({
        tone: "error",
        text:
          result.code === "tooMuch"
            ? t("errorTooMuch", { amount: formatPriceCents(result.balanceCents ?? 0) })
            : t("errorGeneric"),
      });
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          dir="ltr"
          inputMode="decimal"
          aria-label={t("paymentAmount")}
          placeholder="₪"
          value={amount}
          onChange={(e) =>
            setAmount(normalizeBarcode(e.target.value).replace(",", ".").replace(/[^\d.]/g, "").slice(0, 9))
          }
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          className="h-10 w-28"
        />
        <Button type="button" size="sm" variant="outline" onClick={() => setAmount(String(balanceCents / 100))}>
          {t("payAll")}
        </Button>
        {(["cash", "card"] as const).map((m) => (
          <Button
            key={m}
            type="button"
            size="sm"
            variant={method === m ? "default" : "outline"}
            onClick={() => setMethod(m)}
          >
            {t(m)}
          </Button>
        ))}
        <Button type="button" size="sm" disabled={amountCents === null || tooMuch || isPending} onClick={submit}>
          {isPending ? t("saving") : t("recordPayment")}
        </Button>
      </div>
      {tooMuch && (
        <p className="text-sm text-red-700">{t("errorTooMuch", { amount: formatPriceCents(balanceCents) })}</p>
      )}
      {message && (
        <p className={message.tone === "ok" ? "text-sm text-green-700" : "text-sm text-red-700"}>{message.text}</p>
      )}
    </div>
  );
}
