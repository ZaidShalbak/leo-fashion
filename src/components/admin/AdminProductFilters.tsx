"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SearchIcon, XIcon } from "lucide-react";

import { usePathname, useRouter } from "@/i18n/navigation";

type Option = { id: string; label: string };

const selectClass =
  "border-input h-10 rounded-lg border bg-white px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/**
 * Search and filters for the admin products list. Only changes the URL
 * (q, brand, category, status); the page does the filtering server-side.
 */
export function AdminProductFilters({ brands, categories }: { brands: Option[]; categories: Option[] }) {
  const t = useTranslations("AdminProducts");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  function update(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  const hasFilters = ["q", "brand", "category", "status"].some((k) => searchParams.get(k));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="relative min-w-60 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          update("q", query.trim());
        }}
      >
        <SearchIcon
          className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onBlur={() => query.trim() !== (searchParams.get("q") ?? "") && update("q", query.trim())}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          className="border-input focus-visible:ring-ring/40 h-10 w-full rounded-lg border bg-white ps-9 pe-3 text-sm outline-none focus-visible:ring-2"
        />
      </form>
      <select
        aria-label={t("brandLabel")}
        className={selectClass}
        value={searchParams.get("brand") ?? ""}
        onChange={(event) => update("brand", event.target.value)}
      >
        <option value="">{t("filterBrandAll")}</option>
        {brands.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <select
        aria-label={t("collectionsLabel")}
        className={selectClass}
        value={searchParams.get("category") ?? ""}
        onChange={(event) => update("category", event.target.value)}
      >
        <option value="">{t("filterCategoryAll")}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <select
        aria-label={t("statusLabel")}
        className={selectClass}
        value={searchParams.get("status") ?? ""}
        onChange={(event) => update("status", event.target.value)}
      >
        <option value="">{t("filterStatusAll")}</option>
        <option value="active">{t("statusActive")}</option>
        <option value="draft">{t("statusDraft")}</option>
        <option value="archived">{t("statusArchived")}</option>
      </select>
      {hasFilters && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            router.replace(pathname);
          }}
          className="text-muted-foreground hover:text-foreground inline-flex h-10 items-center gap-1 px-2 text-sm font-medium"
        >
          <XIcon className="size-4" aria-hidden="true" />
          {t("clearFilters")}
        </button>
      )}
    </div>
  );
}
