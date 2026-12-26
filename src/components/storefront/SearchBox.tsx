"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { SearchIcon, XIcon } from "lucide-react";

import { Link } from "@/i18n/navigation";
import { searchSite, type SearchResults } from "@/server/actions/search";
import { LeoLoadingMark } from "./Logo";
import { PriceDisplay } from "./PriceDisplay";

const EMPTY_RESULTS: SearchResults = { products: [], brands: [], collections: [] };
const DEBOUNCE_MS = 300;

/**
 * Header search — a magnifying-glass icon that expands into an inline
 * input (same "icon or absolute dropdown panel, never pushes sibling
 * layout" approach as UserMenu) with live results grouped into
 * brands/categories/products as you type. Shared between the desktop nav
 * and the mobile top bar, same as CartIconLink.
 *
 * A brand/category match also pulls in that brand's/category's products
 * into the product list (see searchSite), so the brand/category links
 * here are an addition on top of the product results, not a replacement
 * for them.
 */
export function SearchBox({
  alwaysOpen = false,
  inline = false,
  autoFocus = false,
}: {
  alwaysOpen?: boolean;
  /** Results render in the page flow (the /search page) instead of a dropdown. */
  inline?: boolean;
  autoFocus?: boolean;
} = {}) {
  const t = useTranslations("SearchBox");
  const [open, setOpen] = useState(alwaysOpen);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);
  const [isPending, startTransition] = useTransition();
  const [hasSearched, setHasSearched] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // alwaysOpen renders the input pre-expanded on every page load — it's
    // not a just-opened state, so it shouldn't steal focus the way
    // clicking the icon-toggle open does.
    if (open && (!alwaysOpen || autoFocus)) inputRef.current?.focus();
  }, [open, alwaysOpen, autoFocus]);

  // Wrapped in useCallback (rather than a plain function) so the
  // outside-click/Escape effect below can list it as a dependency without
  // re-subscribing its listeners on every render.
  const close = useCallback(() => {
    // alwaysOpen has no icon state to collapse back to — closing just
    // clears the query/results, the input itself stays visible.
    if (!alwaysOpen) setOpen(false);
    setQuery("");
    setResults(EMPTY_RESULTS);
    setHasSearched(false);
  }, [alwaysOpen]);

  useEffect(() => {
    if (!open || inline) return;

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) close();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, close, inline]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        const found = await searchSite(trimmed);
        setResults(found);
        setHasSearched(true);
      });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query]);

  function handleQueryChange(value: string) {
    setQuery(value);
    if (!value.trim()) {
      setResults(EMPTY_RESULTS);
      setHasSearched(false);
    }
  }

  const showPanel = open && query.trim().length > 0;
  const noResults =
    hasSearched &&
    !isPending &&
    results.products.length === 0 &&
    results.brands.length === 0 &&
    results.collections.length === 0;

  return (
    <div ref={containerRef} className={alwaysOpen ? "relative w-full" : "relative"}>
      {open ? (
        <div
          className={`flex h-11 items-center gap-2 rounded-full bg-[#F1EEE8] px-4 ${alwaysOpen ? "w-full" : ""}`}
        >
          <SearchIcon className="text-muted-foreground size-4 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={t("placeholder")}
            aria-label={t("placeholder")}
            className={`text-foreground placeholder:text-muted-foreground bg-transparent text-base outline-none sm:text-sm ${alwaysOpen ? "w-full" : "w-32 sm:w-48"}`}
          />
          {!alwaysOpen && (
            <button
              type="button"
              onClick={close}
              aria-label={t("close")}
              className="text-muted-foreground hover:text-foreground shrink-0 transition"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("open")}
          className="text-foreground/80 hover:text-foreground flex size-11 items-center justify-center transition"
        >
          <SearchIcon className="size-5" />
        </button>
      )}

      {showPanel && (
        <div
          role="listbox"
          // Below `sm`, a 320px panel anchored to the search icon (which
          // sits well left-of-center among the mobile top bar's icons) can
          // run past the screen edge — `end-0` extends the panel *toward*
          // the icon's start side, and there isn't 320px of room there on
          // a narrow phone. `fixed inset-x-4` sidesteps that entirely by
          // positioning relative to the viewport instead of the icon.
          // `sm:` and up reverts to the icon-anchored dropdown, where a
          // 320px panel always has room.
          className={
            inline
              ? "mt-3 py-1 text-base"
              : `border-border bg-background fixed inset-x-4 top-16 z-20 max-h-96 overflow-auto rounded-md border py-1 text-sm shadow-md sm:absolute sm:inset-x-auto sm:top-full sm:mt-1 sm:max-w-[calc(100vw-2rem)] ${alwaysOpen ? "sm:start-0 sm:w-full sm:max-w-md" : "sm:end-0 sm:w-80"}`
          }
        >
          {/* !hasSearched, not isPending && !hasSearched — showPanel already
              guarantees a non-empty query, and there's a debounce-sized gap
              between the first keystroke and startTransition actually
              kicking off (isPending only flips true once the debounce timer
              fires). Gating on isPending alone left that gap rendering an
              empty panel with nothing in it. !hasSearched covers the whole
              "no first result yet" window — both waiting out the debounce
              and the search itself being pending — while still handing off
              to the results/noResults branches below once a first result
              has landed, so retyping doesn't re-show the spinner. */}
          {!hasSearched && (
            <div className="flex items-center justify-center px-3 py-4">
              <LeoLoadingMark label={t("searching")} className="text-muted-foreground h-6 w-auto" />
            </div>
          )}

          {noResults && (
            <p className="text-muted-foreground px-3 py-3">{t("noResults", { query: query.trim() })}</p>
          )}

          {results.brands.length > 0 && (
            <div className="border-border border-b py-1 last:border-b-0">
              <p className="text-muted-foreground px-3 pt-1 pb-1 text-xs font-medium tracking-wide uppercase">
                {t("brands")}
              </p>
              {results.brands.map((brand) => (
                <Link
                  key={brand.id}
                  href={`/brands/${brand.slug}`}
                  onClick={close}
                  className="hover:bg-muted block px-3 py-2 transition"
                >
                  {brand.name}
                </Link>
              ))}
            </div>
          )}

          {results.collections.length > 0 && (
            <div className="border-border border-b py-1 last:border-b-0">
              <p className="text-muted-foreground px-3 pt-1 pb-1 text-xs font-medium tracking-wide uppercase">
                {t("categories")}
              </p>
              {results.collections.map((collection) => (
                <Link
                  key={collection.id}
                  href={`/collections/${collection.handle}`}
                  onClick={close}
                  className="hover:bg-muted block px-3 py-2 transition"
                >
                  {collection.title}
                </Link>
              ))}
            </div>
          )}

          {results.products.length > 0 && (
            <div className="py-1">
              <p className="text-muted-foreground px-3 pt-1 pb-1 text-xs font-medium tracking-wide uppercase">
                {t("products")}
              </p>
              {results.products.map((product) => (
                <Link
                  key={product.id}
                  href={`/products/${product.slug}`}
                  onClick={close}
                  className="hover:bg-muted flex items-center gap-3 px-3 py-2 transition"
                >
                  <span className="bg-muted relative size-10 shrink-0 overflow-hidden rounded">
                    {product.imageUrl && (
                      <Image src={product.imageUrl} alt="" fill sizes="40px" className="object-cover" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    {product.brandName && (
                      <span className="text-muted-foreground block text-xs">{product.brandName}</span>
                    )}
                    <span className="block truncate">{product.title}</span>
                  </span>
                  <PriceDisplay
                    cents={product.priceCents}
                    compareAtCents={product.compareAtCents ?? undefined}
                    className="shrink-0 text-xs"
                  />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
