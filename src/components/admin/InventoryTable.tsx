"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { MinusIcon, PlusIcon } from "lucide-react";

import { useRouter } from "@/i18n/navigation";
import { adjustInventory } from "@/server/actions/admin/inventory";

export type InventoryRow = {
  id: string;
  productTitle: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
};

const REASONS = ["reasonArrived", "reasonCount", "reasonDamaged"] as const;

/**
 * Stock table with −/+ buttons. Changes are kept on the screen (rows turn
 * blue, the side box lists them) until saved with one reason, or undone.
 * Each saved change goes through adjustInventory, so it's checked and
 * written to the audit log with the reason and who made it.
 */
export function InventoryTable({ rows, threshold }: { rows: InventoryRow[]; threshold: number }) {
  const t = useTranslations("AdminInventory");
  const router = useRouter();
  const [pending, setPending] = useState<Record<string, number>>({});
  const [reasonKey, setReasonKey] = useState<(typeof REASONS)[number] | "other" | null>(null);
  const [otherReason, setOtherReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();

  const changes = rows.filter((r) => (pending[r.id] ?? 0) !== 0);

  function step(row: InventoryRow, by: number) {
    setError(null);
    setPending((prev) => {
      const next = (prev[row.id] ?? 0) + by;
      if (row.quantity + next < 0) return prev;
      return { ...prev, [row.id]: next };
    });
  }

  function save() {
    const reason = reasonKey === "other" ? otherReason.trim() : reasonKey ? t(reasonKey) : "";
    if (!reason) {
      setError(t("errorReasonRequired"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const failed: string[] = [];
      for (const row of changes) {
        const result = await adjustInventory({ variantId: row.id, delta: pending[row.id] ?? 0, reason });
        if (!result.success) failed.push(`${row.productTitle} (${row.size} / ${row.color}): ${result.error}`);
      }
      if (failed.length > 0) setError(failed.join(" · "));
      setPending({});
      setReasonKey(null);
      setOtherReason("");
      router.refresh();
    });
  }

  function undo() {
    setPending({});
    setReasonKey(null);
    setOtherReason("");
    setError(null);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="border-border min-w-0 overflow-x-auto rounded-xl border">
        <table className="w-full text-[0.9375rem]">
          <thead className="bg-muted text-muted-foreground text-sm font-bold">
            <tr>
              <th className="px-4 py-3 text-start">{t("columnProduct")}</th>
              <th className="hidden px-4 py-3 text-start sm:table-cell">{t("columnSizeColor")}</th>
              <th className="px-4 py-3 text-start">{t("columnStock")}</th>
              <th className="hidden px-4 py-3 sm:table-cell" />
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {rows.map((row) => {
              const delta = pending[row.id] ?? 0;
              const value = row.quantity + delta;
              const changed = delta !== 0;
              const soldOut = !changed && row.quantity <= 0;
              const low = !changed && !soldOut && row.quantity <= threshold;
              return (
                <tr
                  key={row.id}
                  className={
                    changed ? "bg-blue-50" : soldOut ? "bg-red-50/70" : low ? "bg-amber-50/70" : ""
                  }
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold">{row.productTitle}</p>
                    <p className="sm:hidden">
                      {row.size} · {row.color}
                    </p>
                    <p dir="ltr" className="text-muted-foreground text-start font-mono text-xs">
                      {row.sku}
                    </p>
                  </td>
                  <td className="hidden px-4 py-3 whitespace-nowrap sm:table-cell">
                    {row.size} · {row.color}
                  </td>
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-1" dir="ltr">
                      <button
                        type="button"
                        onClick={() => step(row, -1)}
                        disabled={isSaving || value <= 0}
                        aria-label={t("decrease", { item: `${row.productTitle} ${row.size} ${row.color}` })}
                        className="border-border hover:bg-muted flex size-10 items-center justify-center rounded-lg border bg-white disabled:opacity-40"
                      >
                        <MinusIcon className="size-4" aria-hidden="true" />
                      </button>
                      <span
                        className={`w-10 text-center sm:w-12 text-lg font-bold ${changed ? "text-primary" : ""}`}
                        aria-live="polite"
                      >
                        {value}
                      </span>
                      <button
                        type="button"
                        onClick={() => step(row, 1)}
                        disabled={isSaving}
                        aria-label={t("increase", { item: `${row.productTitle} ${row.size} ${row.color}` })}
                        className="border-border hover:bg-muted flex size-10 items-center justify-center rounded-lg border bg-white disabled:opacity-40"
                      >
                        <PlusIcon className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-end whitespace-nowrap sm:table-cell">
                    {changed ? (
                      <span className="text-primary text-sm font-semibold">
                        {t("wasChange", { was: row.quantity, delta: delta > 0 ? `+${delta}` : `${delta}` })}
                      </span>
                    ) : soldOut ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-semibold text-red-900">
                        {t("soldOut")}
                      </span>
                    ) : low ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-900">
                        {t("lowStock")}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="text-muted-foreground px-4 py-10 text-center">{t("noRows")}</p>
        )}
      </div>

      {/* Below xl the list comes first, so unsaved changes stick to the bottom of the screen. */}
      <aside
        className={`xl:sticky xl:top-24 xl:bottom-auto xl:self-start ${
          changes.length > 0 ? "sticky bottom-3 z-20" : ""
        }`}
      >
        {changes.length === 0 ? (
          <div className="border-border text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
            {t("howToAdjust")}
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-blue-200 bg-blue-50 p-5 shadow-lg xl:bg-blue-50/50 xl:shadow-none">
            <h2 className="font-bold">{t("unsavedHeading", { count: changes.length })}</h2>
            <ul className="max-h-40 space-y-2 overflow-y-auto text-sm xl:max-h-none">
              {changes.map((row) => {
                const delta = pending[row.id] ?? 0;
                return (
                  <li key={row.id}>
                    <p className="font-semibold">
                      {row.productTitle} · {row.size} / {row.color}
                    </p>
                    <p className="text-muted-foreground">
                      {t("fromTo", {
                        from: row.quantity,
                        to: row.quantity + delta,
                        delta: delta > 0 ? `+${delta}` : `${delta}`,
                      })}
                    </p>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-2">
              <p className="text-sm font-semibold">{t("reasonLabel")}</p>
              <div className="flex flex-wrap gap-2">
                {[...REASONS, "other" as const].map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={reasonKey === key}
                    onClick={() => setReasonKey(key)}
                    className={`inline-flex h-9 items-center rounded-full border px-3 text-sm font-semibold transition ${
                      reasonKey === key
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-white hover:bg-muted"
                    }`}
                  >
                    {key === "other" ? t("reasonOther") : t(key)}
                  </button>
                ))}
              </div>
              {reasonKey === "other" && (
                <input
                  autoFocus
                  value={otherReason}
                  onChange={(e) => setOtherReason(e.target.value)}
                  placeholder={t("reasonPlaceholder")}
                  maxLength={200}
                  className="border-input h-10 w-full rounded-lg border bg-white px-3 text-sm"
                />
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={save}
                disabled={isSaving}
                className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-10 flex-1 items-center justify-center rounded-lg px-4 font-semibold disabled:opacity-50"
              >
                {isSaving ? t("saving") : t("save")}
              </button>
              <button
                type="button"
                onClick={undo}
                disabled={isSaving}
                className="border-border hover:bg-muted inline-flex min-h-10 items-center rounded-lg border bg-white px-4 font-semibold disabled:opacity-50"
              >
                {t("undo")}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
