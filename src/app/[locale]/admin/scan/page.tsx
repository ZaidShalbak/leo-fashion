import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { requireStaff } from "@/server/auth";
import { PhoneScanner } from "@/components/admin/PhoneScanner";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/scan">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminScan" });
  return { title: t("heading") };
}

/** Phone camera scanning: stock checks, linking barcodes and stock counts. */
export default async function AdminScanPage() {
  await requireStaff();
  return <PhoneScanner />;
}
