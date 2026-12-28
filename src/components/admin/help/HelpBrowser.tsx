"use client";

import { useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { HELP_GROUPS, type HelpGuide } from "@/lib/helpGuides";
import { GuideView } from "./GuideView";

/** Normalizes Arabic so a search finds "إرجاع" from "ارجاع" and "الشيفت" from "شيفت". */
function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

/** The help page: search, guide cards by group, and the chosen guide beside them. */
export function HelpBrowser({ guides, initialId }: { guides: HelpGuide[]; initialId: string | null }) {
  const t = useTranslations("AdminHelp");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(
    guides.some((g) => g.id === initialId) ? initialId : (guides[0]?.id ?? null),
  );

  const groups = useMemo(() => {
    const q = fold(query.trim());
    const matches = (g: HelpGuide) =>
      !q || fold([g.title, ...g.steps, g.tip ?? "", g.fix ?? ""].join(" ")).includes(q);
    return HELP_GROUPS.map((group) => ({
      group,
      items: guides.filter((g) => g.group === group && matches(g)),
    })).filter((g) => g.items.length > 0);
  }, [guides, query]);

  const selected = guides.find((g) => g.id === selectedId) ?? null;

  function select(id: string) {
    setSelectedId(id);
    // Keep the address shareable (and the back button sensible) without a reload.
    const url = new URL(window.location.href);
    url.searchParams.set("guide", id);
    window.history.replaceState(null, "", url);
    // On a phone the guide is below the list: bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("help-guide")?.scrollIntoView({ block: "start" });
    }
  }

  return (
    <div className="space-y-5">
      <label className="border-input flex max-w-xl items-center gap-2 rounded-lg border bg-white px-3">
        <SearchIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
        <span className="sr-only">{t("searchLabel")}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchPlaceholder")}
          className="min-h-11 flex-1 bg-transparent outline-none"
        />
      </label>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-6">
          {groups.length === 0 && <p className="text-muted-foreground">{t("noResults")}</p>}
          {groups.map(({ group, items }) => (
            <section key={group} className="space-y-2.5">
              <h2 className="text-lg font-bold">
                {t(`group_${group}`)}
                {group === "owner" && (
                  <span className="text-muted-foreground ms-2 text-sm font-medium">{t("ownerGroupNote")}</span>
                )}
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {items.map((g) => {
                  const active = g.id === selectedId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => select(g.id)}
                      aria-pressed={active}
                      className={`flex min-h-16 flex-col items-start gap-1 rounded-xl border-2 px-4 py-3 text-start transition ${
                        active ? "border-primary bg-blue-50" : "border-border hover:border-blue-300 bg-white"
                      }`}
                    >
                      <span className="font-semibold">{g.title}</span>
                      <span className="text-muted-foreground text-sm">
                        {t("stepsCount", { count: g.steps.length })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {selected && (
          <article
            id="help-guide"
            className="border-border scroll-mt-20 rounded-2xl border bg-white p-5 shadow-sm lg:sticky lg:top-24 lg:w-[26rem] lg:shrink-0"
          >
            <GuideView guide={selected} />
          </article>
        )}
      </div>
    </div>
  );
}
