import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { getHelpGuides } from "@/lib/helpGuides";
import { HelpBrowser } from "@/components/admin/help/HelpBrowser";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/help">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminHelp" });
  return { title: t("heading") };
}

/** Step-by-step guides for the shop. Staff don't see the owner-only ones. */
export default async function AdminHelpPage({ params, searchParams }: PageProps<"/[locale]/admin/help">) {
  const user = await requireStaff();
  const { locale } = await params;
  const { guide } = await searchParams;
  const t = await getTranslations("AdminHelp");
  const guides = getHelpGuides(locale, user.role === "admin");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("heading")}</h1>
        <p className="text-muted-foreground mt-1">{t("intro")}</p>
      </div>
      <HelpBrowser guides={guides} initialId={typeof guide === "string" ? guide : null} />
    </div>
  );
}
