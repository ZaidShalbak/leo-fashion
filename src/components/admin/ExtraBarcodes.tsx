"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { XIcon } from "lucide-react";

import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import { removeExtraBarcode } from "@/server/actions/admin/barcodes";
import { barcodeErrorMessage } from "./barcodeErrors";

/**
 * The further barcodes an item answers to (imported from the old POS), each
 * with a remove button. Clearing the main barcode field leaves these in
 * place, so without this list a tag could still find the item with no way
 * to see why.
 */
export function ExtraBarcodes({ variantId, barcodes }: { variantId: string; barcodes: string[] }) {
  const t = useTranslations("AdminBarcodes");
  const router = useRouter();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (barcodes.length === 0) return null;

  async function remove(barcode: string) {
    const ok = await confirm({
      title: t("removeExtraConfirm", { barcode }),
      variant: "destructive",
      confirmLabel: t("removeExtraConfirmButton"),
    });
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      const result = await removeExtraBarcode({ variantId, barcode });
      if (result.success) router.refresh();
      else setError(barcodeErrorMessage(t, result.code));
    });
  }

  return (
    <div className="mt-1.5 space-y-1">
      <p className="text-muted-foreground text-xs">{t("extraBarcodes")}</p>
      <ul className="flex max-w-xs flex-wrap gap-1">
        {barcodes.map((barcode) => (
          <li
            key={barcode}
            dir="ltr"
            className="bg-muted flex items-center gap-1 rounded-md py-0.5 ps-2 pe-0.5 font-mono text-xs"
          >
            {barcode}
            <button
              type="button"
              className="hover:bg-background text-muted-foreground hover:text-destructive rounded p-1 disabled:opacity-50"
              aria-label={t("removeExtra", { barcode })}
              disabled={isPending}
              onClick={() => remove(barcode)}
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="text-destructive max-w-xs text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
