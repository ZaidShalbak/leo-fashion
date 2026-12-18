import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { NewProductForm } from "@/components/admin/NewProductForm";
import { localize } from "@/lib/localizedContent";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/products/new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminProducts" });
  return { title: t("metaTitleNew") };
}

export default async function NewProductPage({
  params,
}: PageProps<"/[locale]/admin/products/new">) {
  const { locale } = await params;
  const [collections, brands] = await Promise.all([
    db.collection.findMany({ orderBy: { title: "asc" } }),
    db.brand.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <NewProductForm
      collections={collections.map((c) => ({ id: c.id, label: localize(c.title, c.titleAr, locale) }))}
      brands={brands.map((b) => ({ id: b.id, label: b.name }))}
    />
  );
}
