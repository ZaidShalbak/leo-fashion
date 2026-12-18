import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { ReturnsScreen } from "@/components/pos/ReturnsScreen";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/pos/returns">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "PosReturns" });
  return { title: t("heading") };
}

export default async function PosReturnsPage({ params }: PageProps<"/[locale]/pos/returns">) {
  const user = await requireStaff();
  const { locale } = await params;
  return <ReturnsScreen locale={locale} staffName={user.name ?? user.email} />;
}
