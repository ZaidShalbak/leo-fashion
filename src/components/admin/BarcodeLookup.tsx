"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ImageIcon, ScanBarcodeIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { lookupBarcode, type LookupBarcodeResult } from "@/server/actions/admin/barcodes";
import { barcodeErrorMessage } from "./barcodeErrors";

/** "Scan to look up": shows which size/color a tag is linked to, with live price and stock. */
export function BarcodeLookup() {
  const t = useTranslations("AdminBarcodes");
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<LookupBarcodeResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function lookUp() {
    if (!value.trim()) return;
    startTransition(async () => {
      setResult(await lookupBarcode({ barcode: value }));
      setValue("");
      inputRef.current?.focus();
    });
  }

  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      <Label htmlFor="barcode-lookup" className="flex items-center gap-2 font-medium">
        <ScanBarcodeIcon className="size-4" aria-hidden="true" />
        {t("lookupLabel")}
      </Label>
      <Input
        id="barcode-lookup"
        ref={inputRef}
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder={t("lookupPlaceholder")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            lookUp();
          }
        }}
        disabled={isPending}
        className="h-11 max-w-md font-mono"
      />

      <div aria-live="polite">
        {result?.success && (
          <div className="flex items-center gap-3">
            <div className="bg-muted flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md">
              {result.variant.imageUrl ? (
                <Image
                  src={result.variant.imageUrl}
                  alt={result.variant.productTitle}
                  width={56}
                  height={56}
                  className="size-14 object-cover"
                />
              ) : (
                <ImageIcon className="text-muted-foreground size-5" aria-hidden="true" />
              )}
            </div>
            <div className="text-sm">
              <p className="font-medium">
                {result.variant.productTitle} · {result.variant.size} / {result.variant.color}
              </p>
              <p className="text-muted-foreground">
                <span dir="ltr" className="font-mono">
                  {result.variant.barcode}
                </span>{" "}
                · <span dir="ltr">{formatPriceCents(result.variant.priceCents)}</span> ·{" "}
                {t("lookupStock", { count: result.variant.inventoryQuantity })}
              </p>
            </div>
          </div>
        )}
        {result && !result.success && (
          <p className="text-destructive text-sm" role="alert">
            {result.code === "notFound" && result.barcode
              ? t("lookupNotFound", { barcode: result.barcode })
              : barcodeErrorMessage(t, result.code)}
          </p>
        )}
      </div>
    </section>
  );
}
