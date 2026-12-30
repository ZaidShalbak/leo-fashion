import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { calculateChangeCents } from "@/lib/pos";
import { SHOP_TIME_ZONE } from "@/lib/businessDay";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { getStoreSettings } from "@/server/settings";
import { ReceiptActions } from "@/components/pos/ReceiptActions";
import { ReceiptBarcode } from "@/components/pos/ReceiptBarcode";
import { receiptLabel } from "@/server/receiptLabel";
import { getCreditStatus } from "@/server/credit";

function Money({ cents }: { cents: number }) {
  return (
    <span dir="ltr" className="tabular-nums">
      {formatPriceCents(cents)}
    </span>
  );
}

/**
 * A printable receipt for a counter sale. Laid out for an 80mm receipt
 * printer (a narrow column), which also prints fine on A4 paper.
 */
export default async function ReceiptPage({
  params,
  searchParams,
}: PageProps<"/[locale]/pos/receipt/[orderId]">) {
  await requireStaff();
  const { locale, orderId } = await params;
  const { print } = await searchParams;
  const t = await getTranslations("PosReceipt");

  const [{ receiptNote }, order] = await Promise.all([getStoreSettings(), db.order.findUnique({ where: { id: orderId }, include: {
      items: true,
      soldBy: { select: { name: true } },
      returns: { orderBy: { createdAt: "asc" }, include: { items: true } },
    },
  })]);
  if (!order || order.channel !== "in_store") notFound();

  const totalCents = order.subtotalCents - order.discountCents;
  const credit = await getCreditStatus(order.id);
  const changeCents =
    order.cashReceivedCents === null ? null : calculateChangeCents(totalCents, order.cashReceivedCents);
  const dateFormat = new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: SHOP_TIME_ZONE,
  });
  const dateTime = dateFormat.format(order.createdAt);
  const titleByItemId = new Map(order.items.map((item) => [item.id, item]));

  return (
    <div className="flex flex-col items-center gap-4 p-6 print:block print:p-0">
      <ReceiptActions autoPrint={print === "1"} label={t("print")} fitTo="receipt" />

      <article
        id="receipt"
        className="w-[80mm] bg-white p-4 font-mono text-[13px] leading-snug text-black shadow print:px-[4mm] print:py-[3mm] print:shadow-none"
      >
        <header className="mb-3 text-center">
          <p dir="ltr" className="text-lg font-bold tracking-widest">
            LEO FASHION
          </p>
          <p>{t("title")}</p>
          <p>{t("number", { number: receiptLabel(order) })}</p>
          <p>{dateTime}</p>
          {order.soldBy?.name && <p>{t("servedBy", { name: order.soldBy.name })}</p>}
          {order.shippingName && <p>{t("customer", { name: order.shippingName })}</p>}
          {order.shippingPhone && <p dir="ltr">{order.shippingPhone}</p>}
        </header>

        <table className="w-full border-y border-dashed border-black">
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="py-1 pe-2">
                  <p>{item.titleSnapshot}</p>
                  <p className="text-[11px]">
                    {item.size} · {item.color} · {item.quantity} × <Money cents={item.priceCents} />
                  </p>
                </td>
                <td className="py-1 text-end whitespace-nowrap">
                  <Money cents={item.priceCents * item.quantity} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-2 space-y-0.5">
          <div className="flex justify-between">
            <dt>{t("subtotal")}</dt>
            <dd>
              <Money cents={order.subtotalCents} />
            </dd>
          </div>
          {order.discountCents > 0 && (
            <div className="flex justify-between">
              <dt>
                {order.discountPercentSnapshot
                  ? t("discount", { percent: order.discountPercentSnapshot })
                  : t("discountPlain")}
              </dt>
              <dd>
                −<Money cents={order.discountCents} />
              </dd>
            </div>
          )}
          <div className="flex justify-between border-t border-dashed border-black pt-1 text-base font-bold">
            <dt>{t("total")}</dt>
            <dd>
              <Money cents={totalCents} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>{t("paymentMethod")}</dt>
            <dd>
              {order.paymentMethod === "credit"
                ? t("credit")
                : order.paymentMethod === "card"
                  ? t("card")
                  : t("cash")}
            </dd>
          </div>
          {credit && (
            <>
              <div className="flex justify-between">
                <dt>{t("creditPaid")}</dt>
                <dd>
                  <Money cents={credit.paidCents} />
                </dd>
              </div>
              <div className="flex justify-between font-bold">
                <dt>{t("creditOwed")}</dt>
                <dd>
                  <Money cents={credit.balanceCents} />
                </dd>
              </div>
            </>
          )}
          {order.cashReceivedCents !== null && (
            <div className="flex justify-between">
              <dt>{t("cashReceived")}</dt>
              <dd>
                <Money cents={order.cashReceivedCents} />
              </dd>
            </div>
          )}
          {changeCents !== null && (
            <div className="flex justify-between">
              <dt>{t("change")}</dt>
              <dd>
                <Money cents={changeCents} />
              </dd>
            </div>
          )}
        </dl>

        {order.returns.map((ret) => (
          <section key={ret.id} className="mt-3 border-t border-dashed border-black pt-2">
            <p className="font-bold">{t("returnHeading", { date: dateFormat.format(ret.createdAt) })}</p>
            {ret.items.map((ri) => {
              const item = titleByItemId.get(ri.orderItemId);
              return (
                <div key={ri.id} className="flex justify-between gap-2 text-[12px]">
                  <span>
                    {ri.quantity} × {item?.titleSnapshot} · {item?.size} · {item?.color}
                  </span>
                  <span className="whitespace-nowrap">
                    −<Money cents={ri.refundCents} />
                  </span>
                </div>
              );
            })}
            {ret.debtReducedCents > 0 && (
              <div className="flex justify-between">
                <span>{t("returnOffDebt")}</span>
                <span className="font-bold whitespace-nowrap">
                  −<Money cents={ret.debtReducedCents} />
                </span>
              </div>
            )}
            {ret.refundCents - ret.debtReducedCents > 0 && (
              <div className="flex justify-between">
                <span>{ret.refundMethod === "card" ? t("refundCard") : t("refundCash")}</span>
                <span className="font-bold whitespace-nowrap">
                  −<Money cents={ret.refundCents - ret.debtReducedCents} />
                </span>
              </div>
            )}
          </section>
        ))}

        {order.receiptNumber !== null && <ReceiptBarcode receiptNumber={order.receiptNumber} />}
        <p className="mt-2 text-center">{t("thanks")}</p>
        {receiptNote && (
          <p className="mt-2 border-t border-dashed border-black pt-2 text-center text-[14px] font-bold">
            {receiptNote}
          </p>
        )}
      </article>
    </div>
  );
}
