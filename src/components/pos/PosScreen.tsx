"use client";

import { HelpButton } from "@/components/admin/help/HelpButton";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  ArrowRightLeftIcon,
  BanknoteIcon,
  CheckCircle2Icon,
  CreditCardIcon,
  ImageIcon,
  MinusIcon,
  NotebookPenIcon,
  PlusIcon,
  PrinterIcon,
  ScanBarcodeIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { Link } from "@/i18n/navigation";
import { ShiftControls } from "@/components/admin/ShiftControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { normalizeBarcode } from "@/lib/barcode";
import {
  calculateChangeCents,
  calculatePosTotals,
  calculatePosTotalsForAmount,
  formatDiscountPercent,
  maxDiscountCents,
  quickCashAmountsCents,
} from "@/lib/pos";
import { lookupBarcode } from "@/server/actions/admin/barcodes";
import { createInStoreSale, type InStoreSaleResult } from "@/server/actions/admin/pos";
import { barcodeErrorMessage } from "@/components/admin/barcodeErrors";
import { cn } from "@/lib/utils";

export type PosVariant = {
  id: string;
  size: string;
  color: string;
  stock: number;
  barcode: string | null;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
};

export type PosProduct = {
  id: string;
  title: string;
  brandName: string | null;
  imageUrl: string | null;
  variants: PosVariant[];
};

type CartLine = {
  variantId: string;
  title: string;
  size: string;
  color: string;
  priceCents: number;
  imageUrl: string | null;
  stock: number;
  quantity: number;
};

type Notice = { tone: "ok" | "warn" | "error"; text: string } | null;

const DISCOUNT_PRESETS = [0, 5, 10, 15, 20];

/** Shekels typed by staff ("150" or "150.5") → agorot, or null if not a number. */
function parseShekels(value: string): number | null {
  const normalized = normalizeBarcode(value).replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

function Price({ cents, className }: { cents: number; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {formatPriceCents(cents)}
    </span>
  );
}

function Thumb({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("bg-muted relative flex items-center justify-center overflow-hidden", className)}>
      {url ? (
        <Image src={url} alt={alt} fill sizes="200px" className="object-cover" />
      ) : (
        <ImageIcon className="text-muted-foreground size-6" aria-hidden="true" />
      )}
    </div>
  );
}

/**
 * The counter's sale screen. Prices and stock shown here are for staff
 * only: createInStoreSale re-reads both from the database when a sale is
 * completed, so a stale screen can never sell at a wrong price or oversell.
 */
export function PosScreen({
  products,
  staffName,
  locale,
  title,
  maxDiscountPercent,
  shiftControls,
}: {
  shiftControls: React.ComponentProps<typeof ShiftControls>;
  products: PosProduct[];
  staffName: string;
  locale: "en" | "ar";
  title: string;
  /** 100 for admins; the admin-set limit for staff (also enforced server-side). */
  maxDiscountPercent: number;
}) {
  const t = useTranslations("Pos");
  const tBarcode = useTranslations("AdminBarcodes");
  const scanRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState<string | null>(null);
  const [picking, setPicking] = useState<PosProduct | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [customDiscount, setCustomDiscount] = useState("");
  // A discount typed in shekels instead of a percentage ("" = not used).
  const [discountAmountInput, setDiscountAmountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "credit">("cash");
  // On a credit sale (دين): what the customer pays now, if anything.
  const [creditPaidInput, setCreditPaidInput] = useState("");
  const [creditPaidMethod, setCreditPaidMethod] = useState<"cash" | "card">("cash");
  const [cashInput, setCashInput] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [completed, setCompleted] = useState<Extract<InStoreSaleResult, { success: true }> | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  // Stock already in this sale, so the grid shows what's left on the shelf.
  const inCart = useMemo(() => new Map(cart.map((l) => [l.variantId, l.quantity])), [cart]);

  const byBarcode = useMemo(() => {
    const map = new Map<string, { product: PosProduct; variant: PosVariant }>();
    for (const product of products) {
      for (const variant of product.variants) {
        if (variant.barcode) map.set(variant.barcode, { product, variant });
      }
    }
    return map;
  }, [products]);

  const brands = useMemo(
    () => [...new Set(products.map((p) => p.brandName).filter((b): b is string => !!b))].sort(),
    [products]
  );

  const visibleProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (!brand || p.brandName === brand) &&
        (!q ||
          p.title.toLowerCase().includes(q) ||
          (p.brandName ?? "").toLowerCase().includes(q) ||
          p.variants.some((v) => v.barcode?.includes(normalizeBarcode(q))))
    );
  }, [products, query, brand]);

  const subtotalCents = cart.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
  // An amount discount never goes above the staff limit: typing more shows
  // the limit and applies it, so what the screen shows is what's charged.
  const discountLimitCents = maxDiscountCents(subtotalCents, maxDiscountPercent);
  const typedDiscountCents = discountAmountInput === "" ? null : parseShekels(discountAmountInput);
  const discountAmountCents =
    typedDiscountCents === null ? null : Math.min(typedDiscountCents, discountLimitCents);
  const discountOverLimit = typedDiscountCents !== null && typedDiscountCents > discountLimitCents;
  const totals =
    discountAmountCents !== null
      ? calculatePosTotalsForAmount(subtotalCents, discountAmountCents)
      : { ...calculatePosTotals(subtotalCents, discountPercent), discountPercent };
  const cashCents = parseShekels(cashInput);
  const changeCents =
    paymentMethod === "cash" && cashCents !== null
      ? calculateChangeCents(totals.totalCents, cashCents)
      : null;
  const cashTooLow = paymentMethod === "cash" && cashCents !== null && changeCents === null;
  const isCredit = paymentMethod === "credit";
  const creditPaidCents = isCredit ? (parseShekels(creditPaidInput) ?? 0) : 0;
  const creditOwedCents = Math.max(0, totals.totalCents - creditPaidCents);
  const creditPaidTooMuch = isCredit && cart.length > 0 && creditPaidCents >= totals.totalCents;
  const creditMissingCustomer =
    isCredit && (customerName.trim() === "" || customerPhone.replace(/\D/g, "").length < 7);
  const itemCount = cart.reduce((sum, l) => sum + l.quantity, 0);

  // A scanner "types" wherever focus is. If staff tapped elsewhere, send
  // printable keys back to the scan box so a scan is never lost.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPicking(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      scanRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function addLine(line: Omit<CartLine, "quantity">) {
    const current = inCart.get(line.variantId) ?? 0;
    if (current + 1 > line.stock) {
      setNotice({ tone: "warn", text: t("noticeOutOfStock", { item: describe(line) }) });
      return;
    }
    setCart((lines) =>
      current > 0
        ? lines.map((l) => (l.variantId === line.variantId ? { ...l, quantity: l.quantity + 1 } : l))
        : [...lines, { ...line, quantity: 1 }]
    );
    setNotice({ tone: "ok", text: t("noticeAdded", { item: describe(line) }) });
  }

  function describe(line: { title: string; size: string; color: string }) {
    return `${line.title} · ${line.size} · ${line.color}`;
  }

  function addVariant(product: PosProduct, variant: PosVariant) {
    addLine({
      variantId: variant.id,
      title: product.title,
      size: variant.size,
      color: variant.color,
      priceCents: variant.priceCents,
      imageUrl: variant.imageUrl,
      stock: variant.stock,
    });
  }

  function scan() {
    const raw = query;
    if (!raw.trim()) return;
    const code = normalizeBarcode(raw);
    const local = byBarcode.get(code);
    if (local) {
      addVariant(local.product, local.variant);
      setQuery("");
      return;
    }
    // Not on the grid (e.g. an archived product still on the shelf): ask
    // the server, which knows every linked barcode.
    startTransition(async () => {
      const result = await lookupBarcode({ barcode: raw });
      if (result.success) {
        const v = result.variant;
        addLine({
          variantId: v.variantId,
          title: v.productTitle,
          size: v.size,
          color: v.color,
          priceCents: v.priceCents,
          imageUrl: v.imageUrl,
          stock: v.inventoryQuantity,
        });
        setQuery("");
      } else if (result.code === "notFound" || result.code === "invalid") {
        // Plain words typed into the box are a search, not a failed scan.
        if (visibleProducts.length === 0 || /^\d{6,}$/.test(code)) {
          setNotice({ tone: "error", text: t("noticeUnknownBarcode", { code }) });
          setQuery("");
        }
      } else {
        setNotice({ tone: "error", text: barcodeErrorMessage(tBarcode, result.code) });
        setQuery("");
      }
      scanRef.current?.focus();
    });
  }

  function changeQuantity(variantId: string, delta: number) {
    setCart((lines) =>
      lines
        .map((l) =>
          l.variantId === variantId
            ? { ...l, quantity: Math.min(l.stock, Math.max(0, l.quantity + delta)) }
            : l
        )
        .filter((l) => l.quantity > 0)
    );
  }

  function resetSale() {
    setCart([]);
    setDiscountPercent(0);
    setCustomDiscount("");
    setDiscountAmountInput("");
    setPaymentMethod("cash");
    setCreditPaidInput("");
    setCreditPaidMethod("cash");
    setCashInput("");
    setCustomerName("");
    setCustomerPhone("");
    setNotice(null);
    setCompleted(null);
    setQuery("");
    setTimeout(() => scanRef.current?.focus(), 0);
  }

  function completeSale() {
    startTransition(async () => {
      const result = await createInStoreSale({
        lines: cart.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        discountPercent: discountAmountCents !== null ? 0 : discountPercent,
        discountAmountCents:
          discountAmountCents !== null && discountAmountCents > 0 ? discountAmountCents : undefined,
        paymentMethod,
        cashReceivedCents: paymentMethod === "cash" ? (cashCents ?? undefined) : undefined,
        creditPaidCents: isCredit && creditPaidCents > 0 ? creditPaidCents : undefined,
        creditPaidMethod: isCredit && creditPaidCents > 0 ? creditPaidMethod : undefined,
        customerName,
        customerPhone,
        locale,
      });
      if (result.success) {
        setCompleted(result);
        return;
      }
      switch (result.code) {
        case "outOfStock":
          setNotice({
            tone: "error",
            text: result.item
              ? t("errorOutOfStock", {
                  item: describe(result.item),
                  available: result.item.available,
                })
              : t("errorGeneric"),
          });
          break;
        case "cashTooLow":
          setNotice({ tone: "error", text: t("errorCashTooLow") });
          break;
        case "creditNeedsCustomer":
          setNotice({ tone: "error", text: t("errorCreditNeedsCustomer") });
          break;
        case "creditPaidTooMuch":
          setNotice({ tone: "error", text: t("errorCreditPaidTooMuch") });
          break;
        case "notFound":
          setNotice({ tone: "error", text: t("errorNotFound") });
          break;
        case "discountTooHigh":
          setNotice({
            tone: "error",
            text: t("errorDiscountTooHigh", { percent: result.maxDiscountPercent ?? 0 }),
          });
          break;
        default:
          setNotice({ tone: "error", text: t("errorGeneric") });
      }
    });
  }

  function openReceipt(orderId: string) {
    window.open(`/${locale}/pos/receipt/${orderId}?print=1`, "_blank", "noopener");
  }

  return (
    <div className="flex h-dvh flex-col">
      {/* Top bar */}
      <header className="bg-background flex items-center gap-4 border-b px-4 py-2">
        <span dir="ltr" className="text-lg font-bold tracking-widest">
          LEO FASHION
        </span>
        <span className="text-muted-foreground">{title}</span>
        <span className="text-muted-foreground ms-auto text-sm">{t("staff", { name: staffName })}</span>
        <HelpButton />
        <Button asChild variant="outline" size="sm">
          <Link href="/pos/returns">{t("returns")}</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/day-report">{t("todaysSales")}</Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin">{t("backToAdmin")}</Link>
        </Button>
      </header>
      <ShiftControls {...shiftControls} className="border-b" />

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_26rem]">
        {/* Finding items */}
        <section className="flex min-h-0 flex-col gap-3 p-4">
          <div className="relative">
            <ScanBarcodeIcon
              className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-6 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              ref={scanRef}
              autoFocus
              autoComplete="off"
              aria-label={t("scanLabel")}
              placeholder={t("scanPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  scan();
                }
              }}
              className="bg-background h-14 ps-12 text-lg"
            />
          </div>

          <div aria-live="polite" className="min-h-6">
            {notice && (
              <p
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium",
                  notice.tone === "ok" && "bg-green-100 text-green-900",
                  notice.tone === "warn" && "bg-amber-100 text-amber-900",
                  notice.tone === "error" && "bg-red-100 text-red-900"
                )}
              >
                {notice.text}
              </p>
            )}
          </div>

          {brands.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={brand === null ? "default" : "outline"}
                className="h-10"
                onClick={() => setBrand(null)}
              >
                {t("allBrands")}
              </Button>
              {brands.map((b) => (
                <Button
                  key={b}
                  type="button"
                  variant={brand === b ? "default" : "outline"}
                  className="h-10"
                  onClick={() => setBrand(b)}
                >
                  {b}
                </Button>
              ))}
            </div>
          )}

          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto pb-4 sm:grid-cols-3 xl:grid-cols-4">
            {visibleProducts.length === 0 && (
              <p className="text-muted-foreground col-span-full py-8 text-center">{t("noProducts")}</p>
            )}
            {visibleProducts.map((product) => {
              const stock = product.variants.reduce(
                (sum, v) => sum + v.stock - (inCart.get(v.id) ?? 0),
                0
              );
              const prices = product.variants.map((v) => v.priceCents);
              const minPrice = Math.min(...prices);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => setPicking(product)}
                  disabled={stock <= 0}
                  className="bg-card flex flex-col overflow-hidden rounded-lg border text-start shadow-sm transition active:scale-[0.98] disabled:opacity-50"
                >
                  <Thumb url={product.imageUrl} alt={product.title} className="aspect-square w-full" />
                  <span className="space-y-1 p-2">
                    <span className="line-clamp-2 block text-sm font-medium">{product.title}</span>
                    {product.brandName && (
                      <span className="text-muted-foreground block text-xs">{product.brandName}</span>
                    )}
                    <span className="flex items-center justify-between gap-2">
                      <Price cents={minPrice} className="font-semibold" />
                      <span
                        className={cn(
                          "text-xs",
                          stock <= 0
                            ? "text-red-700"
                            : stock <= 3
                              ? "text-amber-700"
                              : "text-muted-foreground"
                        )}
                      >
                        {stock <= 0 ? t("soldOut") : t("inStock", { count: stock })}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* The current sale */}
        <aside className="bg-background flex min-h-0 flex-col border-s">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="font-semibold">{t("currentSale")}</h2>
            <span className="text-muted-foreground text-sm">{t("itemCount", { count: itemCount })}</span>
          </div>

          {/* Always keeps room for a few lines: the payment controls below scroll instead. */}
          <ul className="min-h-40 flex-1 divide-y overflow-y-auto">
            {cart.length === 0 && (
              <li className="text-muted-foreground px-4 py-10 text-center text-sm">{t("emptySale")}</li>
            )}
            {cart.map((line) => (
              <li key={line.variantId} className="flex items-center gap-3 px-4 py-2">
                <Thumb url={line.imageUrl} alt={line.title} className="size-12 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{line.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {line.size} · {line.color} · <Price cents={line.priceCents} />
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-10"
                    aria-label={t("decrease")}
                    onClick={() => changeQuantity(line.variantId, -1)}
                  >
                    {line.quantity === 1 ? <Trash2Icon /> : <MinusIcon />}
                  </Button>
                  <span className="w-6 text-center font-semibold tabular-nums">{line.quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-10"
                    aria-label={t("increase")}
                    disabled={line.quantity >= line.stock}
                    onClick={() => changeQuantity(line.variantId, 1)}
                  >
                    <PlusIcon />
                  </Button>
                </div>
              </li>
            ))}
          </ul>

          <div className="min-h-0 shrink space-y-3 overflow-y-auto border-t p-4">
            {/* Discount */}
            <div className="space-y-1">
              <p className="text-sm font-medium">{t("discount")}</p>
              <div className="flex flex-wrap items-center gap-2">
                {DISCOUNT_PRESETS.filter((pct) => pct <= maxDiscountPercent).map((pct) => (
                  <Button
                    key={pct}
                    type="button"
                    size="sm"
                    variant={
                      discountPercent === pct && customDiscount === "" && discountAmountInput === ""
                        ? "default"
                        : "outline"
                    }
                    className="h-9 min-w-12"
                    onClick={() => {
                      setDiscountPercent(pct);
                      setCustomDiscount("");
                      setDiscountAmountInput("");
                    }}
                  >
                    {pct === 0 ? t("noDiscount") : `${pct}%`}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{t("otherPercent")}</span>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    aria-label={t("customDiscount")}
                    placeholder="%"
                    value={customDiscount}
                    onChange={(e) => {
                      const value = normalizeBarcode(e.target.value).replace(/\D/g, "").slice(0, 3);
                      // Typing above the limit snaps to the limit, so what's
                      // shown is what will be applied.
                      const percent = value === "" ? 0 : Math.min(maxDiscountPercent, Number(value));
                      setCustomDiscount(value === "" ? "" : String(percent));
                      setDiscountPercent(percent);
                      setDiscountAmountInput("");
                    }}
                    className="h-9 w-16"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{t("orAmount")}</span>
                  <Input
                    dir="ltr"
                    inputMode="decimal"
                    aria-label={t("discountAmount")}
                    placeholder="₪"
                    value={discountAmountInput}
                    onChange={(e) => {
                      const value = normalizeBarcode(e.target.value)
                        .replace(",", ".")
                        .replace(/[^\d.]/g, "")
                        .slice(0, 9);
                      setDiscountAmountInput(value);
                      if (value !== "") {
                        setDiscountPercent(0);
                        setCustomDiscount("");
                      }
                    }}
                    className={cn("h-9 w-24", discountOverLimit && "border-amber-500")}
                  />
                </label>
              </div>
              {discountOverLimit && (
                <p className="text-xs text-amber-700">
                  {t("discountAmountCapped", { amount: formatPriceCents(discountLimitCents) })}
                </p>
              )}
              {maxDiscountPercent < 100 && (
                <p className="text-muted-foreground text-xs">
                  {t("discountLimit", { percent: maxDiscountPercent })}
                </p>
              )}
            </div>

            {/* Totals */}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt>{t("subtotal")}</dt>
                <dd>
                  <Price cents={totals.subtotalCents} />
                </dd>
              </div>
              {totals.discountCents > 0 && (
                <div className="flex justify-between text-green-700">
                  <dt>{t("discountLine", { percent: formatDiscountPercent(totals.discountPercent) })}</dt>
                  <dd>
                    −<Price cents={totals.discountCents} />
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-xl font-bold">
                <dt>{t("total")}</dt>
                <dd>
                  <Price cents={totals.totalCents} />
                </dd>
              </div>
            </dl>

            {/* Payment */}
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant={paymentMethod === "cash" ? "default" : "outline"}
                className="h-12 text-base"
                onClick={() => setPaymentMethod("cash")}
              >
                <BanknoteIcon /> {t("cash")}
              </Button>
              <Button
                type="button"
                variant={paymentMethod === "card" ? "default" : "outline"}
                className="h-12 text-base"
                onClick={() => setPaymentMethod("card")}
              >
                <CreditCardIcon /> {t("card")}
              </Button>
              <Button
                type="button"
                variant={paymentMethod === "credit" ? "default" : "outline"}
                className="h-12 text-base"
                onClick={() => setPaymentMethod("credit")}
              >
                <NotebookPenIcon /> {t("credit")}
              </Button>
            </div>

            {isCredit && (
              <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
                <p className="font-medium text-amber-950">{t("creditHint")}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    aria-label={t("customerName")}
                    placeholder={t("customerNameRequired")}
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="bg-white"
                  />
                  <Input
                    dir="ltr"
                    type="tel"
                    aria-label={t("customerPhone")}
                    placeholder={t("customerPhoneRequired")}
                    maxLength={30}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="bg-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2">
                    <span>{t("creditPaidNow")}</span>
                    <Input
                      dir="ltr"
                      inputMode="decimal"
                      placeholder="0"
                      value={creditPaidInput}
                      onChange={(e) =>
                        setCreditPaidInput(
                          normalizeBarcode(e.target.value).replace(",", ".").replace(/[^\d.]/g, "").slice(0, 9)
                        )
                      }
                      className="h-9 w-24 bg-white"
                    />
                  </label>
                  {creditPaidCents > 0 && (
                    <div className="flex gap-1">
                      {(["cash", "card"] as const).map((method) => (
                        <Button
                          key={method}
                          type="button"
                          size="sm"
                          variant={creditPaidMethod === method ? "default" : "outline"}
                          className="h-9"
                          onClick={() => setCreditPaidMethod(method)}
                        >
                          {t(method)}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
                <p className="flex items-center justify-between font-semibold text-amber-950">
                  <span>{t("creditOwed")}</span>
                  <Price cents={creditOwedCents} />
                </p>
                {creditPaidTooMuch && <p className="text-red-700">{t("errorCreditPaidTooMuch")}</p>}
              </div>
            )}

            {paymentMethod === "cash" && cart.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("cashReceived")}</p>
                <div className="flex flex-wrap gap-2">
                  {quickCashAmountsCents(totals.totalCents).map((amount) => (
                    <Button
                      key={amount}
                      type="button"
                      size="sm"
                      variant={cashCents === amount ? "default" : "outline"}
                      className="h-9"
                      onClick={() => setCashInput(String(amount / 100))}
                    >
                      {amount === totals.totalCents ? t("exact") : <Price cents={amount} />}
                    </Button>
                  ))}
                  <Input
                    dir="ltr"
                    inputMode="decimal"
                    aria-label={t("cashOther")}
                    placeholder={t("cashOther")}
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="h-9 w-24"
                  />
                </div>
                {changeCents !== null && (
                  <p className="flex items-center justify-between rounded-md bg-green-50 px-3 py-2 font-semibold text-green-900">
                    <span>{t("change")}</span>
                    <Price cents={changeCents} />
                  </p>
                )}
                {cashTooLow && <p className="text-sm text-red-700">{t("errorCashTooLow")}</p>}
              </div>
            )}

            {/* Optional customer (asked for above on a credit sale) */}
            <details className={cn("text-sm", isCredit && "hidden")}>
              <summary className="cursor-pointer font-medium">{t("customerOptional")}</summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Input
                  aria-label={t("customerName")}
                  placeholder={t("customerName")}
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
                <Input
                  dir="ltr"
                  type="tel"
                  aria-label={t("customerPhone")}
                  placeholder={t("customerPhone")}
                  maxLength={30}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            </details>
          </div>

          <div className="shrink-0 border-t p-4">
            <Button
              type="button"
              className="h-14 w-full bg-green-700 text-lg hover:bg-green-800"
              disabled={
                cart.length === 0 || cashTooLow || creditPaidTooMuch || creditMissingCustomer || isPending
              }
              onClick={completeSale}
            >
              {isPending ? t("completing") : t("completeSale")}
            </Button>
          </div>
        </aside>
      </div>

      {/* Size / color picker */}
      {picking && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPicking(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={picking.title}
            className="bg-background w-full max-w-2xl rounded-xl p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start gap-4">
              <Thumb url={picking.imageUrl} alt={picking.title} className="size-24 shrink-0 rounded-lg" />
              <div className="flex-1">
                <h3 className="text-lg font-semibold">{picking.title}</h3>
                {picking.brandName && <p className="text-muted-foreground text-sm">{picking.brandName}</p>}
                <p className="text-muted-foreground mt-1 text-sm">{t("pickVariant")}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("close")}
                onClick={() => setPicking(null)}
              >
                <XIcon />
              </Button>
            </div>
            <div className="grid max-h-[60dvh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
              {picking.variants.map((variant) => {
                const left = variant.stock - (inCart.get(variant.id) ?? 0);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={left <= 0}
                    onClick={() => {
                      addVariant(picking, variant);
                      setPicking(null);
                      scanRef.current?.focus();
                    }}
                    className="hover:border-primary flex flex-col gap-1 rounded-lg border p-3 text-start transition active:scale-[0.98] disabled:opacity-40"
                  >
                    <span className="font-semibold">
                      {variant.size} · {variant.color}
                    </span>
                    <Price cents={variant.priceCents} />
                    <span className={cn("text-xs", left <= 0 ? "text-red-700" : "text-muted-foreground")}>
                      {left <= 0 ? t("soldOut") : t("inStock", { count: left })}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sale completed */}
      {completed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" className="bg-background w-full max-w-md space-y-4 rounded-xl p-6 text-center shadow-xl">
            <CheckCircle2Icon className="mx-auto size-14 text-green-700" aria-hidden="true" />
            <h3 className="text-xl font-bold">{t("saleCompleted")}</h3>
            <p className="text-muted-foreground text-sm">
              {t("receiptNumber", { number: completed.receiptNumber })}
            </p>
            <p className="text-lg">
              {t("total")}: <Price cents={completed.totalCents} className="font-bold" />
            </p>
            {completed.creditOwedCents !== null && (
              <p className="rounded-md bg-amber-50 py-3 text-2xl font-bold text-amber-950">
                {t("creditOwed")}: <Price cents={completed.creditOwedCents} />
              </p>
            )}
            {completed.changeCents !== null && (
              <p className="rounded-md bg-green-50 py-3 text-2xl font-bold text-green-900">
                {t("change")}: <Price cents={completed.changeCents} />
              </p>
            )}
            <p className="flex items-center justify-center gap-2 text-sm text-green-800">
              <ArrowRightLeftIcon className="size-4" aria-hidden="true" />
              {t("stockUpdated")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12"
                onClick={() => openReceipt(completed.orderId)}
              >
                <PrinterIcon /> {t("printReceipt")}
              </Button>
              <Button type="button" className="h-12" autoFocus onClick={resetSale}>
                {t("newSale")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
