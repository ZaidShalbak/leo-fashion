import { getTranslations } from "next-intl/server";

import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { SHOP_TIME_ZONE } from "@/lib/businessDay";

type OrderReturnsProps = {
  locale: string;
  items: { id: string; titleSnapshot: string; size: string; color: string }[];
  returns: {
    id: string;
    createdAt: Date;
    refundMethod: string;
    refundCents: number;
    debtReducedCents: number;
    note: string | null;
    processedBy: { name: string | null; email: string } | null;
    items: { id: string; orderItemId: string; quantity: number; refundCents: number; restocked: boolean }[];
  }[];
};

/** Returns made against an order, on its admin detail page. */
export async function OrderReturns({ locale, items, returns }: OrderReturnsProps) {
  if (returns.length === 0) return null;
  const t = await getTranslations("AdminOrders");
  const byId = new Map(items.map((item) => [item.id, item]));
  const format = new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: SHOP_TIME_ZONE,
  });

  return (
    <section className="mt-8 max-w-2xl space-y-3">
      <h2 className="text-lg font-semibold">{t("returnsHeading")}</h2>
      {returns.map((ret) => (
        <div key={ret.id} className="bg-card space-y-2 rounded-lg border p-4 text-sm">
          <p className="text-muted-foreground">
            {format.format(ret.createdAt)}
            {ret.processedBy && ` · ${t("returnBy", { name: ret.processedBy.name || ret.processedBy.email })}`}
          </p>
          <ul className="space-y-1">
            {ret.items.map((ri) => {
              const item = byId.get(ri.orderItemId);
              return (
                <li key={ri.id} className="flex justify-between gap-3">
                  <span>
                    {ri.quantity} × {item?.titleSnapshot} · {item?.size} · {item?.color}
                    {!ri.restocked && <span className="ms-2 text-amber-700">({t("returnDamaged")})</span>}
                  </span>
                  <span dir="ltr" className="tabular-nums">
                    −{formatPriceCents(ri.refundCents)}
                  </span>
                </li>
              );
            })}
          </ul>
          {ret.debtReducedCents > 0 && (
            <p className="flex justify-between border-t pt-2 font-semibold">
              <span>{t("returnDebtReduced")}</span>
              <span dir="ltr" className="tabular-nums">
                −{formatPriceCents(ret.debtReducedCents)}
              </span>
            </p>
          )}
          {ret.refundCents - ret.debtReducedCents > 0 && (
            <p className="flex justify-between border-t pt-2 font-semibold">
              <span>{ret.refundMethod === "card" ? t("refundCard") : t("refundCash")}</span>
              <span dir="ltr" className="tabular-nums">
                −{formatPriceCents(ret.refundCents - ret.debtReducedCents)}
              </span>
            </p>
          )}
          {ret.note && <p className="text-muted-foreground">{ret.note}</p>}
        </div>
      ))}
    </section>
  );
}
