"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { assignBarcode, clearBarcode } from "@/server/actions/admin/barcodes";
import { barcodeErrorMessage } from "./barcodeErrors";

/**
 * One variant's barcode field. Built for the scan workflow: click the field,
 * scan the tag (the scanner types the code and presses Enter), and it saves
 * and moves focus to the next row's field, so a whole rail of items can be
 * linked without touching the mouse between scans.
 */
export function BarcodeCell({
  variantId,
  initialBarcode,
  label,
}: {
  variantId: string;
  initialBarcode: string | null;
  label: string;
}) {
  const t = useTranslations("AdminBarcodes");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialBarcode ?? "");
  const [saved, setSaved] = useState(initialBarcode);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const dirty = value.trim() !== (saved ?? "");

  function focusNextField() {
    const fields = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-barcode-input]"));
    const index = inputRef.current ? fields.indexOf(inputRef.current) : -1;
    fields[index + 1]?.focus();
  }

  function save(moveOn: boolean) {
    setError(null);
    setJustSaved(false);
    if (!value.trim()) {
      if (saved) remove();
      return;
    }
    startTransition(async () => {
      const result = await assignBarcode({ variantId, barcode: value });
      if (result.success) {
        setSaved(result.barcode);
        setValue(result.barcode ?? "");
        setJustSaved(true);
        if (moveOn) focusNextField();
        router.refresh();
      } else {
        setError(barcodeErrorMessage(t, result.code, result.takenBy));
        inputRef.current?.select();
      }
    });
  }

  function remove() {
    setError(null);
    setJustSaved(false);
    startTransition(async () => {
      const result = await clearBarcode({ variantId });
      if (result.success) {
        setSaved(null);
        setValue("");
        router.refresh();
      } else {
        setError(barcodeErrorMessage(t, result.code));
      }
    });
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Input
          ref={inputRef}
          data-barcode-input=""
          dir="ltr"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          placeholder={t("barcodePlaceholder")}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setJustSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save(true);
            }
          }}
          aria-invalid={error ? true : undefined}
          className="h-9 w-44 font-mono text-sm"
        />
        {dirty ? (
          <Button type="button" size="sm" onClick={() => save(false)} disabled={isPending}>
            {t("save")}
          </Button>
        ) : saved ? (
          <Button type="button" size="sm" variant="ghost" onClick={remove} disabled={isPending}>
            {t("clear")}
          </Button>
        ) : null}
        {justSaved && !dirty && (
          <span className="text-muted-foreground flex items-center gap-1 text-xs" role="status">
            <CheckIcon className="size-3.5" aria-hidden="true" />
            {t("saved")}
          </span>
        )}
      </div>
      {error && (
        <p className="text-destructive max-w-xs text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
