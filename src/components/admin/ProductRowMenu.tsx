"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CopyIcon, ExternalLinkIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { Link, useRouter } from "@/i18n/navigation";
import { deleteProduct, duplicateProduct } from "@/server/actions/admin/products";
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";

/**
 * The "⋯" menu on a product row/card: edit, view in store, copy as a new
 * product, and, last and in red, delete forever (always confirmed). Kept
 * out of the row itself so a delete can't be hit by accident next to
 * Archive.
 */
export function ProductRowMenu({
  productId,
  productTitle,
  productSlug,
}: {
  productId: string;
  productTitle: string;
  productSlug: string;
}) {
  const t = useTranslations("AdminProducts");
  const router = useRouter();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function handleDuplicate() {
    setOpen(false);
    setError(null);
    startTransition(async () => {
      const result = await duplicateProduct({ productId });
      if (result.success && result.newProductId) {
        router.push(`/admin/products/${result.newProductId}/edit`);
      } else if (!result.success) {
        setError(result.error);
      }
    });
  }

  async function handleDelete() {
    setOpen(false);
    const confirmed = await confirm({
      title: t("deleteProductTitle", { title: productTitle }),
      description: t("cannotBeUndone"),
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      variant: "destructive",
    });
    if (!confirmed) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteProduct({ productId });
      if (result.success) router.refresh();
      else setError(result.error);
    });
  }

  const itemClass =
    "hover:bg-muted flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-start text-sm font-medium";

  return (
    <div ref={ref} className="relative inline-flex items-center gap-2">
      {error && (
        <span role="alert" className="text-destructive max-w-48 text-xs whitespace-normal">
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={isPending}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("moreActions", { title: productTitle })}
        className="border-border hover:bg-muted flex size-10 items-center justify-center rounded-lg border bg-white disabled:opacity-50"
      >
        <MoreHorizontalIcon className="size-5" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          className="border-border absolute end-0 top-full z-20 mt-1 w-56 rounded-lg border bg-white p-1 shadow-lg"
        >
          <Link role="menuitem" href={`/admin/products/${productId}/edit`} className={itemClass}>
            <PencilIcon className="size-4" aria-hidden="true" />
            {t("edit")}
          </Link>
          <Link
            role="menuitem"
            href={`/products/${productSlug}`}
            target="_blank"
            className={itemClass}
          >
            <ExternalLinkIcon className="size-4" aria-hidden="true" />
            {t("viewInStore")}
          </Link>
          <button role="menuitem" type="button" onClick={handleDuplicate} className={itemClass}>
            <CopyIcon className="size-4" aria-hidden="true" />
            {t("copyAsNew")}
          </button>
          <div className="border-border my-1 border-t" />
          <button
            role="menuitem"
            type="button"
            onClick={handleDelete}
            className={`${itemClass} text-destructive hover:bg-red-50`}
          >
            <Trash2Icon className="size-4" aria-hidden="true" />
            {t("deleteForever")}
          </button>
        </div>
      )}
    </div>
  );
}
