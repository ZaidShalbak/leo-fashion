"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDownIcon, FilterIcon, XIcon } from "lucide-react";

import { usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatPriceCents } from "./PriceDisplay";
import { LeoLoadingMark } from "./Logo";

const SORT_OPTIONS = ["newest", "price-asc", "price-desc"] as const;

type FacetOption = { value: string; label: string };

export type FilterSidebarProps = {
  /** Omit entirely on /collections/[handle] — filtering by category there
   * would just duplicate the page's own scope. */
  categories?: FacetOption[];
  /** Omit entirely on /brands/[slug], same reasoning as categories. */
  brands?: FacetOption[];
  sizes: string[];
  colors: string[];
  /** In cents — the actual min/max basePriceCents across this page's
   * unfiltered scope, so the slider's bounds are always real. */
  priceBounds: { min: number; max: number };
};

/**
 * Sidebar filter panel shared by every storefront product-listing page
 * (/collections/[handle], /brands/[slug], /sale). Reads/writes URL search
 * params directly — data fetching and filtering stay server-side in the
 * page, this component only ever changes the URL (same division of labor
 * the old FilterBar used). Rendered as a permanent left column on large
 * screens and behind a "Filters" Sheet trigger on small ones, sharing one
 * FilterControls implementation so the two surfaces can't drift apart.
 */
export function FilterSidebar(props: FilterSidebarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const t = useTranslations("FilterSidebar");
  const searchParams = useSearchParams();
  const activeCount = ["category", "brand", "color", "size", "minPrice", "inStock"].reduce(
    (n, key) => n + (searchParams.get(key) ? 1 : 0),
    0
  );

  return (
    <>
      <aside className="hidden lg:block">
        <FilterControls {...props} />
      </aside>

      {/* Phones/tablets: Filter button + quick size chips; the full panel
          slides up from the bottom, within thumb reach. */}
      <div className="lg:hidden">
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none]">
            <SheetTrigger asChild>
              <button
                type="button"
                className="border-foreground bg-foreground flex h-10 shrink-0 items-center gap-1.5 border px-4 text-sm font-bold text-white"
              >
                <FilterIcon className="size-4" aria-hidden="true" />
                {t("filtersButton")}
                {activeCount > 0 && <span className="text-white/75">({activeCount})</span>}
              </button>
            </SheetTrigger>
            <QuickSizeChips sizes={props.sizes} />
          </div>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl p-5 pb-0">
            <SheetHeader className="p-0">
              <SheetTitle className="text-lg">{t("filtersButton")}</SheetTitle>
            </SheetHeader>
            <FilterControls {...props} sizeFirst onDone={() => setSheetOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

function SizeButton({ size, on, onClick, tall = false }: { size: string; on: boolean; onClick: () => void; tall?: boolean }) {
  return (
    <button
      type="button"
      dir="ltr"
      aria-pressed={on}
      onClick={onClick}
      className={`flex ${tall ? "h-11" : "h-10"} min-w-12 shrink-0 items-center justify-center border px-3 text-sm ${
        on ? "border-foreground bg-foreground font-bold text-white" : "border-border bg-white"
      }`}
    >
      {size}
    </button>
  );
}

/** One-tap size filter next to the Filter button on phones. */
function QuickSizeChips({ sizes }: { sizes: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const selected = (searchParams.get("size") ?? "").split(",").filter(Boolean);

  function toggle(size: string) {
    const params = new URLSearchParams(searchParams.toString());
    const next = selected.includes(size) ? selected.filter((s) => s !== size) : [...selected, size];
    if (next.length > 0) params.set("size", next.join(","));
    else params.delete("size");
    params.delete("page");
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  return (
    <>
      {sizes.map((size) => (
        <SizeButton key={size} size={size} on={selected.includes(size)} onClick={() => toggle(size)} />
      ))}
    </>
  );
}

function FilterControls({
  categories,
  brands,
  sizes,
  colors,
  priceBounds,
  sizeFirst = false,
  onDone,
}: FilterSidebarProps & { sizeFirst?: boolean; onDone?: () => void }) {
  const t = useTranslations("FilterSidebar");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  // Radix's Select doesn't read the ambient CSS `dir` — it defaults to
  // ltr unless told otherwise, which left the sort dropdown's text
  // stuck left-aligned even inside an RTL page. Passed explicitly here
  // rather than fixed globally in src/components/ui/select.tsx, since
  // PhoneInput's Select deliberately wants to stay ltr always (same
  // "island" pattern as prices/postal codes) regardless of locale.
  const isRtl = useLocale() === "ar";

  function getList(key: string): string[] {
    const raw = searchParams.get(key);
    return raw ? raw.split(",").filter(Boolean) : [];
  }

  function toggleValue(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    const current = getList(key);
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    if (next.length > 0) {
      params.set(key, next.join(","));
    } else {
      params.delete(key);
    }
    // Narrowing/widening the result set almost always changes what page
    // 2+ would even mean — always land back on page 1 rather than risk a
    // stale or now-out-of-range page.
    params.delete("page");
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  function setSort(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "newest") {
      params.delete("sort");
    } else {
      params.set("sort", value);
    }
    params.delete("page");
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname);
    });
  }

  function commitPriceRange(minDollars: number, maxDollars: number) {
    const params = new URLSearchParams(searchParams.toString());
    const boundsMinDollars = priceBounds.min / 100;
    const boundsMaxDollars = priceBounds.max / 100;
    if (minDollars <= boundsMinDollars) {
      params.delete("minPrice");
    } else {
      params.set("minPrice", String(Math.round(minDollars)));
    }
    if (maxDollars >= boundsMaxDollars) {
      params.delete("maxPrice");
    } else {
      params.set("maxPrice", String(Math.round(maxDollars)));
    }
    params.delete("page");
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname);
    });
  }

  const selectedCategories = getList("category");
  const selectedBrands = getList("brand");
  const selectedColors = getList("color");
  const selectedSizes = getList("size");
  const currentSort = searchParams.get("sort") ?? "newest";
  const inStockOnly = searchParams.get("inStock") === "1";

  function setInStock(on: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    if (on) params.set("inStock", "1");
    else params.delete("inStock");
    params.delete("page");
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  const boundsMinDollars = priceBounds.min / 100;
  const boundsMaxDollars = priceBounds.max / 100;
  const urlMinPrice = searchParams.get("minPrice");
  const urlMaxPrice = searchParams.get("maxPrice");

  const hasActiveFilters =
    selectedCategories.length > 0 ||
    selectedBrands.length > 0 ||
    selectedColors.length > 0 ||
    selectedSizes.length > 0 ||
    urlMinPrice !== null ||
    urlMaxPrice !== null ||
    inStockOnly;

  function clearFilters() {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of ["category", "brand", "color", "size", "minPrice", "maxPrice", "inStock", "page"]) {
      params.delete(key);
    }
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  // Size is what shoppers filter by most, so on phones it comes first.
  const sizeSection = sizes.length > 0 && (
    <FilterSection heading={t("sizeHeading")} defaultOpen>
      <div className="flex flex-wrap gap-2">
        {sizes.map((size) => (
          <SizeButton
            key={size}
            size={size}
            tall
            on={selectedSizes.includes(size)}
            onClick={() => toggleValue("size", size)}
          />
        ))}
      </div>
    </FilterSection>
  );

  return (
    // Tighter than before (space-y-4, not -6) since each FilterSection
    // now carries its own bottom border + pb-4, which already reads as
    // a real separator between sections on its own.
    <div className="space-y-4" data-slot="filter-sidebar">
      <div className="flex items-center justify-between">
        <Select value={currentSort} onValueChange={setSort} dir={isRtl ? "rtl" : "ltr"}>
          <SelectTrigger size="sm" className="w-full">
            <SelectValue placeholder={t("sort")} />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`sortOptions.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {hasActiveFilters && (
        <Button variant="ghost" size="sm" onClick={clearFilters} className="text-muted-foreground -ms-3">
          <XIcon className="size-4" />
          {t("clearFilters")}
        </Button>
      )}

      {sizeFirst && sizeSection}

      <label className="border-border flex cursor-pointer items-center justify-between gap-3 border-b pb-4">
        <span>
          <span className="block text-sm font-medium">{t("inStockLabel")}</span>
          <span className="text-muted-foreground block text-xs">{t("inStockHint")}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={inStockOnly}
          onChange={(e) => setInStock(e.target.checked)}
          className="bg-border checked:bg-shop relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full transition before:absolute before:start-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-white before:transition checked:before:translate-x-5 rtl:checked:before:-translate-x-5"
        />
      </label>

      {categories && categories.length > 0 && (
        // Whichever of Category/Brand is this page's *only* scoped-out
        // facet opens by default — the natural "primary" section to land
        // on. Category always qualifies when it's shown at all (either
        // it's the only one, on /sale, or Brand is omitted entirely on
        // /collections/[handle]).
        <FilterSection heading={t("categoryHeading")} defaultOpen>
          <FacetGroup
            idPrefix="category"
            options={categories}
            selected={selectedCategories}
            onToggle={(value) => toggleValue("category", value)}
          />
        </FilterSection>
      )}

      {brands && brands.length > 0 && (
        <FilterSection heading={t("brandHeading")} defaultOpen={!categories || categories.length === 0}>
          <FacetGroup
            idPrefix="brand"
            options={brands}
            selected={selectedBrands}
            onToggle={(value) => toggleValue("brand", value)}
          />
        </FilterSection>
      )}

      <FilterSection heading={t("colorHeading")}>
        <FacetGroup
          idPrefix="color"
          options={colors.map((c) => ({ value: c, label: c }))}
          selected={selectedColors}
          onToggle={(value) => toggleValue("color", value)}
        />
      </FilterSection>

      {!sizeFirst && sizeSection}

      {priceBounds.max > priceBounds.min && (
        <FilterSection heading={t("priceHeading")}>
          <PriceRangeSlider
            // Remounts (resetting local drag state fresh) whenever the
            // URL params or bounds change from outside this control —
            // e.g. "Clear filters", or the bounds narrowing because
            // another facet changed — instead of syncing via an effect.
            // The wrapping FilterSection is unaffected by this remount,
            // so an already-open Price section doesn't collapse just
            // because its contents refreshed.
            key={`${urlMinPrice}-${urlMaxPrice}-${boundsMinDollars}-${boundsMaxDollars}`}
            min={boundsMinDollars}
            max={boundsMaxDollars}
            initialMin={urlMinPrice ? Number(urlMinPrice) : boundsMinDollars}
            initialMax={urlMaxPrice ? Number(urlMaxPrice) : boundsMaxDollars}
            onCommit={commitPriceRange}
          />
        </FilterSection>
      )}

      {onDone && (
        <div className="sticky bottom-0 -mx-5 bg-white px-5 py-4">
          <button type="button" onClick={onDone} className="bg-foreground h-12 w-full text-base font-bold text-white">
            {t("showResults")}
          </button>
        </div>
      )}

      {isPending && (
        <div className="bg-background/90 fixed inset-0 z-40 flex items-center justify-center backdrop-blur-sm">
          <LeoLoadingMark label={t("applying")} className="text-foreground h-16 w-auto sm:h-20" />
        </div>
      )}
    </div>
  );
}

/**
 * Collapsible wrapper shared by every facet section (Category/Brand/
 * Color/Size/Price) — label + a rotating chevron toggling an animated
 * height reveal. Same restrained "timed reveal" easing already
 * established elsewhere (RollingText.tsx, NavMegaMenu.tsx) rather than a
 * spring, kept distinct from the springier size/color-selection motion
 * used on the PDP. `defaultOpen` only applies on first mount — a filter
 * change re-navigates rather than remounting this component, so a
 * section the shopper already opened stays open across "Clear filters"
 * or any other filter interaction.
 */
function FilterSection({
  heading,
  defaultOpen = false,
  children,
}: {
  heading: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-border border-b pb-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-start"
      >
        <h3 className="text-sm font-medium">{heading}</h3>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2, ease: [0.338, 0.015, 0.395, 0.959] }}
          className="text-muted-foreground"
        >
          <ChevronDownIcon className="size-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.338, 0.015, 0.395, 0.959] }}
            className="overflow-hidden"
          >
            <div className="pt-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PriceRangeSlider({
  min,
  max,
  initialMin,
  initialMax,
  onCommit,
}: {
  min: number;
  max: number;
  initialMin: number;
  initialMax: number;
  onCommit: (min: number, max: number) => void;
}) {
  const [range, setRange] = useState<[number, number]>([initialMin, initialMax]);

  return (
    <div className="space-y-3">
      <div dir="ltr">
        <Slider
          min={min}
          max={max}
          step={1}
          value={range}
          onValueChange={(value) => setRange(value as [number, number])}
          onValueCommit={(value) => onCommit(value[0], value[1])}
        />
      </div>
      <div className="text-muted-foreground flex items-center justify-between text-sm" dir="ltr">
        <span>{formatPriceCents(Math.round(range[0] * 100))}</span>
        <span>{formatPriceCents(Math.round(range[1] * 100))}</span>
      </div>
    </div>
  );
}

function FacetGroup({
  idPrefix,
  options,
  selected,
  onToggle,
}: {
  idPrefix: string;
  options: FacetOption[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <ul className="space-y-2">
      {options.map((option) => {
        const id = `filter-${idPrefix}-${option.value}`;
        const checked = selected.includes(option.value);
        return (
          <li key={option.value} className="flex items-center gap-2">
            <Checkbox id={id} checked={checked} onCheckedChange={() => onToggle(option.value)} />
            <label htmlFor={id} className="text-sm leading-none">
              {option.label}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
