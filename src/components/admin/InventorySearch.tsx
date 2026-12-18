"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SearchIcon } from "lucide-react";

import { usePathname, useRouter } from "@/i18n/navigation";

/** Search box for the inventory page: name, SKU, or a scanned barcode. */
export function InventorySearch() {
  const t = useTranslations("AdminInventory");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  function apply(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set("q", value);
    else params.delete("q");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <form
      className="relative min-w-60 flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        apply(query.trim());
      }}
    >
      <SearchIcon
        className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          if (event.target.value === "") apply("");
        }}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        className="border-input focus-visible:ring-ring/40 h-10 w-full rounded-lg border bg-white ps-9 pe-3 text-sm outline-none focus-visible:ring-2"
      />
    </form>
  );
}
