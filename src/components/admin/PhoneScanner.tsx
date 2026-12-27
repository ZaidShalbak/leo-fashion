"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CameraIcon, CameraOffIcon, MinusIcon, PlusIcon, SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { useConfirm } from "@/components/providers/ConfirmDialogProvider";
import { CameraScanner, type CameraError } from "@/components/admin/CameraScanner";
import { SplitSizesPanel, type SplitScan } from "@/components/admin/SplitSizesPanel";
import { assignBarcode } from "@/server/actions/admin/barcodes";
import {
  applyStockCount,
  scanLookup,
  searchProductsForLink,
  type ScanProduct,
} from "@/server/actions/admin/scan";
import { normalizeBarcode } from "@/lib/barcode";
import { cn } from "@/lib/utils";

type Mode = "check" | "split" | "link" | "count";
type Message = { tone: "ok" | "warn" | "error"; text: string } | null;

type CountItem = { title: string; size: string; color: string; baseline: number; counted: number };
type CountState = {
  /** Scanned items, by variant id. */
  items: Record<string, CountItem>;
  /** Other sizes/colors of scanned products, with their stock when first seen. */
  others: Record<string, Omit<CountItem, "counted">>;
};

const COUNT_KEY = "leo-fashion:stock-count:v1";
const EMPTY_COUNT: CountState = { items: {}, others: {} };

function loadCount(): CountState {
  try {
    const raw = window.localStorage.getItem(COUNT_KEY);
    if (!raw) return EMPTY_COUNT;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "items" in parsed && "others" in parsed) {
      return parsed as CountState;
    }
  } catch {
    // Unreadable or blocked storage: start a fresh count.
  }
  return EMPTY_COUNT;
}

function Price({ cents }: { cents: number }) {
  return (
    <span dir="ltr" className="tabular-nums">
      {formatPriceCents(cents)}
    </span>
  );
}

/**
 * The phone page: scan with the camera (or type a code) to check stock,
 * link a tag to a size and color, or count stock. A count in progress is
 * kept on the phone (localStorage), so a refresh or a dropped connection
 * doesn't lose it.
 */
export function PhoneScanner() {
  const t = useTranslations("AdminScan");
  const confirm = useConfirm();
  const [mode, setMode] = useState<Mode>("check");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<CameraError | null>(null);
  const [typed, setTyped] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [isPending, startTransition] = useTransition();

  // Check
  const [checked, setChecked] = useState<{ variantId: string; product: ScanProduct } | null>(null);
  // Split sizes
  const [split, setSplit] = useState<SplitScan | null>(null);
  // Link
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ScanProduct[]>([]);
  // Count
  const [count, setCount] = useState<CountState>(EMPTY_COUNT);
  const [reviewing, setReviewing] = useState(false);
  const [zeroOthers, setZeroOthers] = useState<Record<string, boolean>>({});
  const [lastCounted, setLastCounted] = useState<string | null>(null);

  useEffect(() => {
    // Restore a count in progress (localStorage only exists in the browser).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCount(loadCount());
  }, []);

  // Functional updates, so two quick scans never overwrite each other.
  function updateCount(change: (current: CountState) => CountState) {
    setCount((current) => {
      const next = change(current);
      try {
        window.localStorage.setItem(COUNT_KEY, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the count still works for this visit.
      }
      return next;
    });
  }

  function saveCount(next: CountState) {
    updateCount(() => next);
  }

  function lookupError(code: "invalid" | "arabicKeyboard" | "notFound"): string {
    return code === "arabicKeyboard" ? t("errorArabicKeyboard") : code === "notFound" ? t("errorNotFound") : t("errorInvalid");
  }

  function handleCode(raw: string) {
    const code = normalizeBarcode(raw);
    if (!code) return;
    setMessage(null);
    startTransition(async () => {
      const result = await scanLookup(raw);

      if (mode === "link") {
        if (result.success) {
          const v = result.product.variants.find((x) => x.variantId === result.variantId);
          setMessage({
            tone: "warn",
            text: t("alreadyLinked", { item: `${result.product.title} · ${v?.size} · ${v?.color}` }),
          });
          setPendingCode(null);
        } else if (result.code === "notFound") {
          setPendingCode(result.barcode ?? code);
          setResults([]);
          setSearch("");
        } else {
          setMessage({ tone: "error", text: lookupError(result.code) });
        }
        return;
      }

      if (!result.success) {
        setMessage({ tone: "error", text: lookupError(result.code) });
        if (result.code === "notFound") setPendingCode(result.barcode ?? code);
        if (mode === "check") setChecked(null);
        if (mode === "split") setSplit(null);
        return;
      }
      setPendingCode(null);

      if (mode === "split") {
        setSplit({ code, variantId: result.variantId, product: result.product });
        return;
      }

      if (mode === "check") {
        setChecked({ variantId: result.variantId, product: result.product });
        return;
      }

      // Count: +1 for the scanned item; remember the other sizes/colors.
      const scanned = result.product.variants.find((v) => v.variantId === result.variantId)!;
      const label = `${result.product.title} · ${scanned.size} · ${scanned.color}`;
      updateCount((current) => {
        const items = { ...current.items };
        const existing = items[scanned.variantId];
        items[scanned.variantId] = existing
          ? { ...existing, counted: existing.counted + 1 }
          : { title: result.product.title, size: scanned.size, color: scanned.color, baseline: scanned.stock, counted: 1 };
        const others = { ...current.others };
        for (const v of result.product.variants) {
          if (!(v.variantId in others)) {
            others[v.variantId] = { title: result.product.title, size: v.size, color: v.color, baseline: v.stock };
          }
        }
        return { items, others };
      });
      setLastCounted(scanned.variantId);
      setMessage({ tone: "ok", text: t("counted", { item: label }) });
    });
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    const value = typed.trim();
    if (!value) return;
    setTyped("");
    handleCode(value);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setMessage(null);
    setChecked(null);
    setSplit(null);
    setReviewing(false);
    if (next !== "link") setPendingCode(null);
  }

  // ---- Link ----
  function runSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim();
    if (!q) return;
    startTransition(async () => setResults(await searchProductsForLink(q)));
  }

  async function link(product: ScanProduct, variant: ScanProduct["variants"][number]) {
    if (!pendingCode) return;
    const label = `${product.title} · ${variant.size} · ${variant.color}`;
    const ok = await confirm({
      title: t("linkConfirmTitle", { code: pendingCode }),
      description: variant.barcode
        ? t("linkConfirmReplace", { item: label, old: variant.barcode })
        : t("linkConfirmDescription", { item: label }),
      confirmLabel: t("link"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await assignBarcode({ variantId: variant.variantId, barcode: pendingCode });
      if (result.success) {
        setMessage({ tone: "ok", text: t("linked", { item: label }) });
        setPendingCode(null);
        setResults([]);
        setSearch("");
      } else if (result.code === "taken" && result.takenBy) {
        setMessage({
          tone: "error",
          text: t("alreadyLinked", { item: `${result.takenBy.productTitle} · ${result.takenBy.size} · ${result.takenBy.color}` }),
        });
      } else {
        setMessage({ tone: "error", text: t("errorInvalid") });
      }
    });
  }

  // ---- Count ----
  function adjust(variantId: string, delta: number) {
    updateCount((current) => {
      const item = current.items[variantId];
      if (!item) return current;
      const items = { ...current.items };
      const next = item.counted + delta;
      if (next <= 0) delete items[variantId];
      else items[variantId] = { ...item, counted: next };
      return { ...current, items };
    });
  }

  async function discardCount() {
    const ok = await confirm({
      title: t("discardTitle"),
      description: t("discardDescription"),
      confirmLabel: t("discard"),
      cancelLabel: t("cancel"),
      variant: "destructive",
    });
    if (!ok) return;
    saveCount(EMPTY_COUNT);
    setZeroOthers({});
    setReviewing(false);
    setMessage(null);
  }

  function apply() {
    const lines = [
      ...Object.entries(count.items).map(([variantId, item]) => ({
        variantId,
        counted: item.counted,
        baseline: item.baseline,
      })),
      ...Object.entries(zeroOthers)
        .filter(([variantId, zero]) => zero && !(variantId in count.items))
        .map(([variantId]) => ({ variantId, counted: 0, baseline: count.others[variantId]!.baseline })),
    ];
    startTransition(async () => {
      const result = await applyStockCount({ lines });
      if (!result.success) {
        setMessage({ tone: "error", text: t("errorApply") });
        return;
      }
      saveCount(EMPTY_COUNT);
      setZeroOthers({});
      setReviewing(false);
      setMessage({ tone: "ok", text: t("applied", { count: result.changed }) });
    });
  }

  const countedEntries = Object.entries(count.items);
  const notScanned = Object.entries(count.others).filter(([id]) => !(id in count.items));
  const totalUnits = countedEntries.reduce((sum, [, item]) => sum + item.counted, 0);

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t("intro")}</p>
      </div>

      {/* Modes */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist">
        {(["check", "split", "link", "count"] as const).map((m) => (
          <Button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            variant={mode === m ? "default" : "outline"}
            className="h-11"
            onClick={() => switchMode(m)}
          >
            {t(`mode_${m}`)}
          </Button>
        ))}
      </div>

      {!reviewing && (
        <>
          {cameraOn ? (
            <CameraScanner
              onDetected={handleCode}
              onError={(error) => {
                setCameraError(error);
                setCameraOn(false);
              }}
            />
          ) : null}
          <Button
            type="button"
            variant={cameraOn ? "outline" : "default"}
            className="h-12 w-full text-base"
            onClick={() => {
              setCameraError(null);
              setCameraOn((on) => !on);
            }}
          >
            {cameraOn ? <CameraOffIcon /> : <CameraIcon />}
            {cameraOn ? t("cameraOff") : t("cameraOn")}
          </Button>
          {cameraError && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {cameraError === "permission" ? t("cameraPermission") : t("cameraUnavailable")}
            </p>
          )}

          <form onSubmit={submitTyped} className="flex gap-2">
            <Input
              dir="ltr"
              inputMode="numeric"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={t("typePlaceholder")}
              aria-label={t("typePlaceholder")}
              className="h-11"
              autoComplete="off"
            />
            <Button type="submit" variant="outline" className="h-11" disabled={isPending || !typed.trim()}>
              {t("go")}
            </Button>
          </form>
        </>
      )}

      {message && (
        <p
          role="status"
          className={cn(
            "rounded-md px-3 py-2",
            message.tone === "ok" && "bg-green-50 text-green-900",
            message.tone === "warn" && "bg-amber-50 text-amber-900",
            message.tone === "error" && "bg-red-50 text-red-800"
          )}
        >
          {message.text}
        </p>
      )}

      {/* Unknown code outside link mode: offer to link it */}
      {pendingCode && mode !== "link" && (
        <Button type="button" variant="outline" className="w-full" onClick={() => setMode("link")}>
          {t("linkThis", { code: pendingCode })}
        </Button>
      )}

      {/* ---- Check ---- */}
      {mode === "check" && checked && (
        <section className="bg-card space-y-3 rounded-lg border p-3">
          <div className="flex gap-3">
            {checked.product.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={checked.product.imageUrl} alt="" className="size-20 rounded-md object-cover" />
            )}
            <p className="font-semibold">{checked.product.title}</p>
          </div>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 text-start font-normal">{t("size")}</th>
                <th className="py-1 text-start font-normal">{t("color")}</th>
                <th className="py-1 text-end font-normal">{t("price")}</th>
                <th className="py-1 text-end font-normal">{t("stock")}</th>
              </tr>
            </thead>
            <tbody>
              {checked.product.variants.map((v) => (
                <tr
                  key={v.variantId}
                  className={cn("border-t", v.variantId === checked.variantId && "bg-amber-50 font-semibold")}
                >
                  <td className="py-2">{v.size}</td>
                  <td className="py-2">{v.color}</td>
                  <td className="py-2 text-end">
                    <Price cents={v.priceCents} />
                  </td>
                  <td className={cn("py-2 text-end tabular-nums", v.stock === 0 && "text-red-700")}>
                    {v.stock === 0 ? t("outOfStock") : v.stock}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ---- Split sizes ---- */}
      {mode === "split" && !split && !message && (
        <p className="text-muted-foreground text-sm">{t("splitHint")}</p>
      )}
      {mode === "split" && split && (
        // Remount for each new scan, so the picker starts fresh.
        <SplitSizesPanel key={split.code} scan={split} onUpdated={setSplit} />
      )}

      {/* ---- Link ---- */}
      {mode === "link" && !pendingCode && !message && (
        <p className="text-muted-foreground text-sm">{t("linkHint")}</p>
      )}
      {mode === "link" && pendingCode && (
        <section className="bg-card space-y-3 rounded-lg border p-3">
          <p className="font-medium">
            {t("linkFor")} <span dir="ltr" className="font-mono">{pendingCode}</span>
          </p>
          <form onSubmit={runSearch} className="flex gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="h-11"
            />
            <Button type="submit" className="h-11" disabled={isPending || !search.trim()} aria-label={t("search")}>
              <SearchIcon />
            </Button>
          </form>
          {results.map((product) => (
            <div key={product.productId} className="space-y-2 border-t pt-3">
              <p className="font-medium">{product.title}</p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <Button
                    key={v.variantId}
                    type="button"
                    variant={v.barcode ? "outline" : "secondary"}
                    className="h-auto min-h-11 flex-col items-start py-1"
                    disabled={isPending}
                    onClick={() => link(product, v)}
                  >
                    <span>
                      {v.size} · {v.color}
                    </span>
                    {v.barcode && (
                      <span dir="ltr" className="text-muted-foreground font-mono text-xs">
                        {v.barcode}
                      </span>
                    )}
                  </Button>
                ))}
              </div>
            </div>
          ))}
          {results.length === 0 && search && !isPending && (
            <p className="text-muted-foreground text-sm">{t("searchEmpty")}</p>
          )}
        </section>
      )}

      {/* ---- Count ---- */}
      {mode === "count" && !reviewing && (
        <section className="space-y-3">
          <p className="text-muted-foreground text-sm">{t("countHint")}</p>
          {countedEntries.length > 0 && (
            <>
              <p className="font-medium">{t("countSoFar", { items: countedEntries.length, units: totalUnits })}</p>
              <ul className="bg-card divide-y rounded-lg border">
                {countedEntries.map(([variantId, item]) => (
                  <li key={variantId} className={cn("flex items-center gap-2 p-2", variantId === lastCounted && "bg-green-50")}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {item.size} · {item.color}
                      </p>
                    </div>
                    <Button type="button" size="icon" variant="outline" className="size-10" aria-label={t("less")} onClick={() => adjust(variantId, -1)}>
                      <MinusIcon />
                    </Button>
                    <span className="w-8 text-center font-semibold tabular-nums">{item.counted}</span>
                    <Button type="button" size="icon" variant="outline" className="size-10" aria-label={t("more")} onClick={() => adjust(variantId, 1)}>
                      <PlusIcon />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={discardCount}>
                  {t("discard")}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setCameraOn(false);
                    setReviewing(true);
                    setMessage(null);
                  }}
                >
                  {t("review")}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {mode === "count" && reviewing && (
        <section className="space-y-4">
          <h2 className="font-semibold">{t("reviewHeading")}</h2>
          <table className="bg-card w-full rounded-lg border text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="p-2 text-start font-normal">{t("item")}</th>
                <th className="p-2 text-end font-normal">{t("website")}</th>
                <th className="p-2 text-end font-normal">{t("countedColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {countedEntries.map(([variantId, item]) => (
                <tr key={variantId} className={cn("border-t", item.counted !== item.baseline && "bg-amber-50")}>
                  <td className="p-2">
                    {item.title}
                    <span className="text-muted-foreground block text-xs">
                      {item.size} · {item.color}
                    </span>
                  </td>
                  <td className="p-2 text-end tabular-nums">{item.baseline}</td>
                  <td className="p-2 text-end font-semibold tabular-nums">{item.counted}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {notScanned.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">{t("notScannedHeading")}</p>
              <p className="text-muted-foreground text-sm">{t("notScannedHint")}</p>
              <ul className="bg-card divide-y rounded-lg border">
                {notScanned.map(([variantId, item]) => (
                  <li key={variantId}>
                    <label className="flex items-center gap-3 p-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={!!zeroOthers[variantId]}
                        onChange={(e) => setZeroOthers((z) => ({ ...z, [variantId]: e.target.checked }))}
                      />
                      <span className="flex-1">
                        {item.title} · {item.size} · {item.color}
                      </span>
                      <span className="text-muted-foreground">{t("websiteHas", { count: item.baseline })}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-muted-foreground text-sm">{t("applyHint")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewing(false)}>
              {t("backToCount")}
            </Button>
            <Button type="button" className="bg-green-700 hover:bg-green-800" disabled={isPending} onClick={apply}>
              {t("apply")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
