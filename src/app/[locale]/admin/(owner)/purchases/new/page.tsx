import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { businessDateOf } from "@/lib/businessDay";
import { Link } from "@/i18n/navigation";
import { PurchaseForm } from "@/components/admin/finance/PurchaseForm";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/purchases/new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AdminFinance" });
  return { title: t("newPurchase") };
}

export default async function NewPurchasePage({ searchParams }: PageProps<"/[locale]/admin/purchases/new">) {
  const t = await getTranslations("AdminFinance");
  const { supplier } = await searchParams;
  const suppliers = await db.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const initialSupplierId =
    typeof supplier === "string" && suppliers.some((s) => s.id === supplier) ? supplier : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/purchases" className="text-muted-foreground text-sm hover:underline">
          {t("purchasesHeading")}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">{t("newPurchase")}</h1>
        <p className="text-muted-foreground mt-1">{t("newPurchaseIntro")}</p>
      </div>
      {suppliers.length === 0 ? (
        <p className="bg-card rounded-xl border p-6">
          {t("needSupplierFirst")}{" "}
          <Link href="/admin/suppliers" className="text-primary font-medium underline">
            {t("addSupplier")}
          </Link>
        </p>
      ) : (
        <PurchaseForm suppliers={suppliers} initialSupplierId={initialSupplierId} today={businessDateOf(new Date())} />
      )}
    </div>
  );
}
