"use client";

import { useState } from "react";
import { CircleHelpIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Link, usePathname } from "@/i18n/navigation";
import { getHelpGuides, helpGuideIdsForPath } from "@/lib/helpGuides";
import { GuideView } from "./GuideView";

/**
 * The "?" button: opens the guides for the page that's open, in a dialog,
 * so nothing on the page (a sale in progress, a count) is lost.
 */
export function HelpButton({ isAdmin = false }: { isAdmin?: boolean }) {
  const t = useTranslations("AdminHelp");
  const locale = useLocale();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ids = helpGuideIdsForPath(pathname);
  const all = getHelpGuides(locale, isAdmin);
  const guides = ids.flatMap((id) => all.filter((g) => g.id === id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = guides.find((g) => g.id === selectedId) ?? guides[0] ?? null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="rounded-full"
        aria-label={t("helpButton")}
        title={t("helpButton")}
        onClick={() => {
          setSelectedId(null);
          setOpen(true);
        }}
      >
        <CircleHelpIcon aria-hidden="true" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="admin-theme max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogTitle className="sr-only">{t("dialogTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("dialogDescription")}</DialogDescription>
          {guides.length > 1 && (
            <div className="flex flex-wrap gap-2 pe-8" role="group" aria-label={t("dialogTitle")}>
              {guides.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={g.id === selected?.id}
                  onClick={() => setSelectedId(g.id)}
                  className={`min-h-10 rounded-full border px-3 text-sm font-medium ${
                    g.id === selected?.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white"
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>
          )}
          {selected ? (
            <GuideView guide={selected} headingLevel={3} currentPath={pathname} />
          ) : (
            <p className="text-muted-foreground pe-8">{t("noGuideHere")}</p>
          )}
          <Link
            href={selected ? `/admin/help?guide=${selected.id}` : "/admin/help"}
            onClick={() => setOpen(false)}
            className="text-primary self-start py-2 text-sm font-semibold underline-offset-4 hover:underline"
          >
            {t("allGuides")}
          </Link>
        </DialogContent>
      </Dialog>
    </>
  );
}
