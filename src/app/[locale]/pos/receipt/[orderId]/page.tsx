import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { calculateChangeCents } from "@/lib/pos";
import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { ReceiptActions } from "@/components/pos/ReceiptActions";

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

  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true, soldBy: { select: { name: true } } },
  });
  if (!order || order.channel !== "in_store") notFound();

  const totalCents = order.subtotalCents - order.discountCents;
  const changeCents =
    order.cashReceivedCents === null ? null : calculateChangeCents(totalCents, order.cashReceivedCents);
  const dateTime = new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hebron",
  }).format(order.createdAt);

  return (
    <div className="flex flex-col items-center gap-4 p-6 print:block print:p-0">
      <ReceiptActions autoPrint={print === "1"} label={t("print")} />

      <article className="w-[80mm] bg-white p-4 font-mono text-[13px] leading-snug text-black shadow print:w-full print:max-w-[80mm] print:p-0 print:shadow-none">
        <header className="mb-3 text-center">
          <p dir="ltr" className="text-lg font-bold tracking-widest">
            LEO FASHION
          </p>
          <p>{t("title")}</p>
          <p>{t("number", { number: order.id.slice(-8).toUpperCase() })}</p>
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
              <dt>{t("discount", { percent: order.discountPercentSnapshot ?? 0 })}</dt>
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
            <dd>{order.paymentMethod === "card" ? t("card") : t("cash")}</dd>
          </div>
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

        <p className="mt-4 text-center">{t("thanks")}</p>
      </article>
    </div>
  );
}
