import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]/pos">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pos" });
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * The shop counter's sale screen: full-screen and outside the admin
 * layout (no sidebar) so a touch screen gets every pixel, but gated the
 * same way. Phase 3 widens this to a staff role.
 */
export default async function PosLayout({ children }: LayoutProps<"/[locale]/pos">) {
  await requireStaff();
  return <div className="bg-muted/40 flex min-h-dvh flex-col">{children}</div>;
}
