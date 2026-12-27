"use client";

import { useRouter } from "@/i18n/navigation";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import {
  createPurchase,
  searchVariantsForPurchase,
  type PurchaseVariantOption,
} from "@/server/actions/admin/finance";
import { parseShekels } from "@/lib/finance";
import { PAYOUT_METHODS } from "@/lib/validators/finance";
import { cn } from "@/lib/utils";
import { MethodChips } from "./MoneyOutForm";
import { financeErrorKey, Money, selectClass } from "./shared";

type Method = (typeof PAYOUT_METHODS)[number];
type Line = PurchaseVariantOption & { quantity: string; unitCost: string };
type PaidMode = "full" | "credit" | "part";

function centsToInput(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, "");
}

/**
 * Records goods bought from a supplier. Items are found by scanning a
 * barcode (Enter adds it straight away) or searching by name/SKU; the
 * cost starts at the item's current cost. Saving adds everything to stock.
 */
export function PurchaseForm({
  suppliers,
  initialSupplierId,
  today,
}: {
  suppliers: { id: string; name: string }[];
  initialSupplierId: string | null;
  today: string;
}) {
  const t = useTranslations("AdminFinance");
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [supplierId, setSupplierId] = useState(initialSupplierId ?? "");
  const [date, setDate] = useState(today);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PurchaseVariantOption[] | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [paidMode, setPaidMode] = useState<PaidMode>("full");
  const [paidAmount, setPaidAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();

  const lineCents = (line: Line) => {
    const qty = Number.parseInt(line.quantity, 10);
    const cost = parseShekels(line.unitCost);
    return Number.isFinite(qty) && qty > 0 && cost !== null ? qty * cost : null;
  };
  const totalCents = lines.reduce((sum, l) => sum + (lineCents(l) ?? 0), 0);
  const units = lines.reduce((sum, l) => sum + (Number.parseInt(l.quantity, 10) || 0), 0);

  function addVariant(option: PurchaseVariantOption) {
    setLines((current) => {
      const existing = current.find((l) => l.variantId === option.variantId);
      if (existing) {
        return current.map((l) =>
          l.variantId === option.variantId
            ? { ...l, quantity: String((Number.parseInt(l.quantity, 10) || 0) + 1) }
            : l
        );
      }
      return [...current, { ...option, quantity: "1", unitCost: centsToInput(option.costCents) }];
    });
    setQuery("");
    setResults(null);
    searchRef.current?.focus();
  }

  function runSearch() {
    const q = query.trim();
    if (q.length < 2) return;
    startSearch(async () => {
      const found = await searchVariantsForPurchase(q);
      // A scanned barcode finds exactly one item: add it without a click.
      if (found.length === 1 && /^[\d٠-٩]{6,}$/.test(q)) addVariant(found[0]!);
      else setResults(found);
    });
  }

  function updateLine(variantId: string, patch: Partial<Pick<Line, "quantity" | "unitCost">>) {
    setLines((current) => current.map((l) => (l.variantId === variantId ? { ...l, ...patch } : l)));
  }

  function handleSave() {
    setError(null);
    if (!supplierId) return setError(t("errorNoSupplier"));
    if (lines.length === 0) return setError(t("errorNoLines"));
    const parsedLines: { variantId: string; quantity: number; unitCostCents: number }[] = [];
    for (const line of lines) {
      const quantity = Number.parseInt(line.quantity, 10);
      const unitCostCents = parseShekels(line.unitCost);
      if (!Number.isFinite(quantity) || quantity < 1 || unitCostCents === null) {
        return setError(t("errorLine", { title: `${line.title} ${line.size}/${line.color}` }));
      }
      parsedLines.push({ variantId: line.variantId, quantity, unitCostCents });
    }
    let paidCents = 0;
    if (paidMode === "full") paidCents = totalCents;
    if (paidMode === "part") {
      const parsed = parseShekels(paidAmount);
      if (parsed === null) return setError(t("errorAmount"));
      paidCents = parsed;
    }
    startSave(async () => {
      const result = await createPurchase({
        supplierId,
        purchaseDate: date,
        lines: parsedLines,
        paidCents,
        paidMethod: paidCents > 0 ? method : undefined,
        note,
      });
      if (!result.success) {
        setError(t(financeErrorKey(result.code)));
        return;
      }
      router.push(`/admin/purchases/${result.id}`);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <section className="bg-card space-y-3 rounded-xl border p-4">
          <Label htmlFor="purchase-search">{t("addItems")}</Label>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
          >
            <Input
              id="purchase-search"
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              autoFocus
            />
            <Button type="submit" variant="outline" disabled={searching}>
              {t("search")}
            </Button>
          </form>
          {results && (
            <div className="max-h-72 overflow-y-auto rounded-lg border">
              {results.length === 0 ? (
                <p className="text-muted-foreground p-3 text-sm">
                  {t("noResults")}{" "}
                  <Link href="/admin/products/new" target="_blank" className="text-primary font-medium underline">
                    {t("createProduct")}
                  </Link>
                </p>
              ) : (
                results.map((r) => (
                  <button
                    key={r.variantId}
                    type="button"
                    onClick={() => addVariant(r)}
                    className="hover:bg-muted flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-start last:border-b-0"
                  >
                    <span>
                      <bdi className="font-medium">{r.title}</bdi>
                      <span className="text-muted-foreground ms-2 text-sm">
                        {r.size} / {r.color}
                      </span>
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {t("inStock", { count: r.stock })}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            {t("addItemsHint")}{" "}
            <Link href="/admin/products/new" target="_blank" className="text-primary underline">
              {t("createProduct")}
            </Link>
          </p>
        </section>

        <section className="bg-card rounded-xl border">
          {lines.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">{t("noLines")}</p>
          ) : (
            <ul className="divide-y">
              {lines.map((line) => {
                const cents = lineCents(line);
                return (
                  <li key={line.variantId} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-0 flex-1 basis-48">
                      <bdi className="block truncate font-medium">{line.title}</bdi>
                      <span className="text-muted-foreground text-sm">
                        {line.size} / {line.color} · {t("inStock", { count: line.stock })}
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 text-sm">
                      {t("qty")}
                      <Input
                        value={line.quantity}
                        onChange={(e) => updateLine(line.variantId, { quantity: e.target.value })}
                        inputMode="numeric"
                        dir="ltr"
                        className="w-16 text-center"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-sm">
                      {t("unitCost")}
                      <Input
                        value={line.unitCost}
                        onChange={(e) => updateLine(line.variantId, { unitCost: e.target.value })}
                        inputMode="decimal"
                        dir="ltr"
                        placeholder="0.00"
                        className={cn("w-24", line.unitCost === "" && "border-amber-500")}
                      />
                    </label>
                    <span className="w-24 text-end font-medium">
                      {cents === null ? "—" : <Money cents={cents} />}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("removeLine")}
                      onClick={() => setLines((c) => c.filter((l) => l.variantId !== line.variantId))}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <aside className="bg-card h-fit space-y-4 rounded-xl border p-4 lg:sticky lg:top-20">
        <div className="space-y-1.5">
          <Label htmlFor="purchase-supplier">{t("supplier")}</Label>
          <select
            id="purchase-supplier"
            className={selectClass}
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
          >
            <option value="">{t("chooseSupplier")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Link href="/admin/suppliers" className="text-primary inline-flex items-center gap-1 text-xs underline">
            <PlusIcon className="size-3" />
            {t("newSupplier")}
          </Link>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="purchase-date">{t("date")}</Label>
          <Input
            id="purchase-date"
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            dir="ltr"
          />
        </div>

        <div className="flex items-baseline justify-between border-t pt-3">
          <span className="text-muted-foreground text-sm">{t("unitsCount", { count: units })}</span>
          <span className="text-xl font-bold">
            <Money cents={totalCents} />
          </span>
        </div>

        <div className="space-y-2">
          <Label>{t("paidNow")}</Label>
          <div className="grid grid-cols-3 gap-2">
            {(["full", "credit", "part"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPaidMode(mode)}
                className={cn(
                  "min-h-10 rounded-lg border px-2 text-sm font-medium",
                  paidMode === mode ? "border-primary bg-primary/10 text-primary" : "bg-white hover:bg-muted"
                )}
              >
                {t(`paid_${mode}`)}
              </button>
            ))}
          </div>
          {paidMode === "part" && (
            <Input
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
              inputMode="decimal"
              dir="ltr"
              placeholder={t("paidAmountPlaceholder")}
              aria-label={t("paidAmountPlaceholder")}
            />
          )}
          {paidMode !== "credit" && <MethodChips value={method} onChange={setMethod} />}
          {paidMode !== "full" && <p className="text-muted-foreground text-xs">{t("creditHint")}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="purchase-note">{t("note")}</Label>
          <Input id="purchase-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </div>

        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="button" className="w-full" disabled={saving} onClick={handleSave}>
          {t("savePurchase")}
        </Button>
        <p className="text-muted-foreground text-xs">{t("savePurchaseHint")}</p>
      </aside>
    </div>
  );
}
