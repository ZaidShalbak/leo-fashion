"use client";

import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import type { HelpGuide } from "@/lib/helpGuides";

/** One guide: numbered steps, then "good to know" and "if something goes wrong". */
export function GuideView({
  guide,
  headingLevel = 2,
  currentPath,
}: {
  guide: HelpGuide;
  headingLevel?: 2 | 3;
  /** The open page: no "open the page" button when the guide is about it. */
  currentPath?: string;
}) {
  const t = useTranslations("AdminHelp");
  const Heading = headingLevel === 2 ? "h2" : "h3";

  return (
    <div className="space-y-4">
      <div>
        <p className="text-primary text-sm font-semibold">{t(`group_${guide.group}`)}</p>
        <Heading className="text-xl font-bold">{guide.title}</Heading>
        <p className="text-muted-foreground text-sm">{guide.ownerOnly ? t("forOwner") : t("forEveryone")}</p>
      </div>
      <ol className="space-y-3">
        {guide.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
            >
              {i + 1}
            </span>
            <span className="pt-0.5 leading-relaxed">
              <span className="sr-only">{t("stepLabel", { number: i + 1 })} </span>
              {step}
            </span>
          </li>
        ))}
      </ol>
      {guide.tip && (
        <div className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-950">
          <p className="font-semibold text-emerald-800">{t("tip")}</p>
          <p className="text-sm leading-relaxed">{guide.tip}</p>
        </div>
      )}
      {guide.fix && (
        <div className="rounded-lg bg-amber-50 px-4 py-3 text-amber-950">
          <p className="font-semibold text-amber-800">{t("fix")}</p>
          <p className="text-sm leading-relaxed">{guide.fix}</p>
        </div>
      )}
      {guide.href && guide.href.split("?")[0] !== currentPath && (
        <Link
          href={guide.href}
          className="bg-primary text-primary-foreground inline-flex min-h-10 items-center rounded-md px-4 text-sm font-semibold"
        >
          {t("openPage")}
        </Link>
      )}
    </div>
  );
}
