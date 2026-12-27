"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { MinusIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import { finishSplit, splitToSize, type ScanProduct, type SplitResult } from "@/server/actions/admin/scan";
import { compareSizes, LETTER_SIZES, normalizeSize, ONE_SIZE, WAIST_SIZES } from "@/lib/sizes";
import { cn } from "@/lib/utils";

export type SplitScan = { code: string; variantId: string; product: ScanProduct };

/**
 * Split sizes: the last scanned tag, its colour's sizes so far, and a size
 * picker. Saving gives the tag its size and sets that size's stock.
 */
export function SplitSizesPanel({
  scan,
  onUpdated,
}: {
  scan: SplitScan;
  /** Called with the product as it is after a save, so the list stays fresh. */
  onUpdated: (next: SplitScan) => void;
}) {
  const t = useTranslations("AdminScan");
  const confirm = useConfirm();
  const scanned = scan.product.variants.find((v) => v.variantId === scan.variantId);
  const color = scanned?.color ?? "";
  const colourVariants = scan.product.variants
    .filter((v) => v.color === color)
    .sort((a, b) => compareSizes(a.size, b.size));
  const oneSize = colourVariants.find((v) => v.size === ONE_SIZE) ?? null;
  const realSizes = colourVariants.filter((v) => v.size !== ONE_SIZE);
  const tagSize = scanned && scanned.size !== ONE_SIZE ? scanned.size : null;

  const otherProductSizes = [
    ...new Set(scan.product.variants.map((v) => v.size).filter((s) => s !== ONE_SIZE)),
  ];
  // Jeans sizes are numbers ("32", "32/34"); "3XL" isn't one.
  const isNumberSize = (s: string) => /^\d+(\/\d+)?$/.test(s);
  const looksLikeJeans = otherProductSizes.some(isNumberSize);
  const [kind, setKind] = useState<"letters" | "numbers">(looksLikeJeans ? "numbers" : "letters");
  const [size, setSize] = useState<string | null>(tagSize);
  const [customSize, setCustomSize] = useState("");
  const [quantity, setQuantity] = useState(() => {
    const existing = tagSize ? colourVariants.find((v) => v.size === tagSize)?.stock : undefined;
    return existing && existing > 0 ? existing : 1;
  });
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const chosenSize = customSize.trim() ? normalizeSize(customSize) : size;
  const suggestions = [
    ...new Set([...(kind === "letters" ? LETTER_SIZES : WAIST_SIZES), ...otherProductSizes]),
  ]
    .filter((s) => (kind === "letters" ? !isNumberSize(s) : isNumberSize(s)))
    .sort(compareSizes);

  function errorText(code: Extract<SplitResult, { success: false }>["code"]): string {
    return t(
      code === "sizeInvalid"
        ? "splitErrorSize"
        : code === "inCart"
          ? "splitErrorInCart"
          : code === "arabicKeyboard"
            ? "errorArabicKeyboard"
            : code === "notFound"
              ? "errorNotFound"
              : "errorInvalid"
    );
  }

  function save() {
    if (!chosenSize) {
      setMessage({ tone: "error", text: t("splitErrorSize") });
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await splitToSize({ barcode: scan.code, size: chosenSize, quantity });
      if (!result.success) {
        setMessage({ tone: "error", text: errorText(result.code) });
        return;
      }
      setMessage({ tone: "ok", text: t("splitSaved", { size: chosenSize, count: quantity }) });
      onUpdated({ code: scan.code, variantId: result.variantId, product: result.product });
    });
  }

  async function finish() {
    if (!oneSize) return;
    const ok = await confirm({
      title: t("splitFinishTitle"),
      description:
        oneSize.stock > 0 ? t("splitFinishLeftover", { count: oneSize.stock }) : t("splitFinishEmpty"),
      confirmLabel: t("splitFinish"),
      variant: oneSize.stock > 0 ? "destructive" : "default",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await finishSplit({ variantId: oneSize.variantId });
      if (!result.success) {
        setMessage({
          tone: "error",
          text: result.code === "notSplit" ? t("splitErrorNotSplit") : errorText(result.code),
        });
        return;
      }
      setMessage({ tone: "ok", text: t("splitFinished") });
      onUpdated({ code: scan.code, variantId: result.variantId, product: result.product });
    });
  }

  return (
    <section className="bg-card space-y-4 rounded-lg border p-3">
      <div className="flex gap-3">
        {scan.product.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={scan.product.imageUrl} alt="" className="size-20 rounded-md object-cover" />
        )}
        <div className="min-w-0">
          <p className="font-semibold">
            <bdi>{scan.product.title}</bdi>
          </p>
          <p className="text-muted-foreground text-sm">
            {t("color")}: <bdi>{color}</bdi>
          </p>
          <p dir="ltr" className="text-muted-foreground text-start text-xs">
            {scan.code}
          </p>
          {tagSize && <p className="text-sm font-medium text-green-800">{t("splitTagIs", { size: tagSize })}</p>}
        </div>
      </div>

      {/* This colour so far */}
      <div className="flex flex-wrap gap-2">
        {colourVariants.map((v) => (
          <span
            key={v.variantId}
            className={cn(
              "rounded-md border px-2.5 py-1 text-sm",
              v.size === ONE_SIZE ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-white",
              v.variantId === scan.variantId && "ring-primary ring-2"
            )}
          >
            {v.size === ONE_SIZE ? t("splitOneSize") : v.size} · <span className="tabular-nums">{v.stock}</span>
          </span>
        ))}
      </div>

      {/* Size */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium">{t("splitPickSize")}</p>
          <div className="bg-muted flex rounded-md p-0.5 text-sm">
            {(["letters", "numbers"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn("rounded px-3 py-1", kind === k ? "bg-white shadow-sm" : "text-muted-foreground")}
              >
                {t(k === "letters" ? "splitLetters" : "splitNumbers")}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSize(s);
                setCustomSize("");
              }}
              className={cn(
                "h-12 rounded-lg border text-base font-semibold",
                chosenSize === s && !customSize ? "border-primary bg-primary text-primary-foreground" : "bg-white"
              )}
            >
              {s}
            </button>
          ))}
        </div>
        <Input
          value={customSize}
          onChange={(e) => setCustomSize(e.target.value)}
          placeholder={t("splitOtherSize")}
          aria-label={t("splitOtherSize")}
          dir="ltr"
          className="h-11"
        />
      </div>

      {/* How many */}
      <div className="space-y-2">
        <p className="font-medium">{t("splitHowMany", { size: chosenSize ?? "…" })}</p>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="−"
            onClick={() => setQuantity((q) => Math.max(0, q - 1))}
          >
            <MinusIcon />
          </Button>
          <Input
            value={String(quantity)}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value.replace(/[^\d]/g, ""), 10);
              setQuantity(Number.isFinite(n) ? Math.min(n, 9999) : 0);
            }}
            inputMode="numeric"
            dir="ltr"
            className="h-12 w-20 text-center text-xl font-semibold"
            aria-label={t("splitHowMany", { size: chosenSize ?? "" })}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="+"
            onClick={() => setQuantity((q) => q + 1)}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={cn(
            "rounded-md px-3 py-2",
            message.tone === "ok" ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"
          )}
        >
          {message.text}
        </p>
      )}

      <Button type="button" className="h-12 w-full text-base" disabled={isPending || !chosenSize} onClick={save}>
        {chosenSize ? t("splitSave", { size: chosenSize, count: quantity }) : t("splitPickSize")}
      </Button>
      <p className="text-muted-foreground text-xs">{t("splitNextHint")}</p>

      {oneSize && realSizes.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm">{t("splitOneSizeLeft", { count: oneSize.stock })}</p>
          <Button type="button" variant="outline" className="w-full" disabled={isPending} onClick={finish}>
            {t("splitFinish")}
          </Button>
        </div>
      )}
    </section>
  );
}
