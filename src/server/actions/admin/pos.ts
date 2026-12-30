"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { getPosMaxDiscountPercent } from "@/server/settings";
import { logAudit } from "@/server/audit";
import { inStoreSaleSchema, type InStoreSaleInput } from "@/lib/validators/pos";
import { calculateSubtotalCents, effectivePriceCents } from "@/lib/cart-totals";
import { getBestSaleForProduct, getSaleAdjustedPriceCents } from "@/lib/sales";
import { calculateChangeCents, calculatePosTotals, calculatePosTotalsForAmount, maxDiscountCents } from "@/lib/pos";

// Error codes, translated on the sale screen (messages/*.json → Pos), for
// the same reason as the barcode actions: the counter runs in Arabic too.
export type InStoreSaleErrorCode =
  | "invalid"
  | "notFound"
  | "outOfStock"
  | "cashTooLow"
  | "discountTooHigh"
  | "creditNeedsCustomer"
  | "creditPaidTooMuch";

export type InStoreSaleResult =
  | {
      success: true;
      orderId: string;
      receiptNumber: number;
      totalCents: number;
      changeCents: number | null;
      /** On a credit sale, what the customer still owes. */
      creditOwedCents: number | null;
    }
  | {
      success: false;
      code: InStoreSaleErrorCode;
      item?: { title: string; size: string; color: string; available: number };
      /** With discountTooHigh: the most this staff member may give. */
      maxDiscountPercent?: number;
    };

class InStoreSaleError extends Error {
  constructor(
    public code: InStoreSaleErrorCode,
    public item?: { title: string; size: string; color: string; available: number }
  ) {
    super(code);
  }
}

/**
 * Records a sale made at the shop counter as an `in_store` Order, taking
 * the units out of the same stock the website sells from.
 *
 * Like placeOrder, nothing price-related is trusted from the client: the
 * screen only sends which variants and how many. Prices (including any
 * live Sale) are re-read inside the transaction, and stock comes off with
 * the same conditional `updateMany` (`WHERE inventoryQuantity >= qty`), so
 * an online checkout and the counter racing for the last unit can't both
 * win. Unlike placeOrder, a product's status isn't checked: an item a
 * customer is holding at the counter is sellable even if it's a draft or
 * archived on the website.
 */
export async function createInStoreSale(input: InStoreSaleInput): Promise<InStoreSaleResult> {
  const seller = await requireStaff();

  const parsed = inStoreSaleSchema.safeParse(input);
  if (!parsed.success) {
    const missingCustomer = parsed.error.issues.some((issue) => issue.path[0] === "customerPhone");
    return { success: false, code: missingCustomer ? "creditNeedsCustomer" : "invalid" };
  }
  const data = parsed.data;

  // Staff can only discount up to the admin-set limit; admins aren't limited.
  const maxDiscountPercent = await getPosMaxDiscountPercent(seller);
  if (data.discountPercent > maxDiscountPercent) {
    return { success: false, code: "discountTooHigh", maxDiscountPercent };
  }

  // The same variant scanned twice arrives as two lines; one decrement each.
  const quantities = new Map<string, number>();
  for (const line of data.lines) {
    quantities.set(line.variantId, (quantities.get(line.variantId) ?? 0) + line.quantity);
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const now = new Date();
      const sales = await tx.sale.findMany({ where: { isActive: true } });
      const items: Prisma.OrderItemCreateManyOrderInput[] = [];

      for (const [variantId, quantity] of quantities) {
        const variant = await tx.productVariant.findUnique({
          where: { id: variantId },
          include: {
            product: {
              select: {
                id: true,
                title: true,
                basePriceCents: true,
                brandId: true,
                collections: { select: { collectionId: true } },
              },
            },
          },
        });
        if (!variant) throw new InStoreSaleError("notFound");

        const decremented = await tx.productVariant.updateMany({
          where: { id: variantId, inventoryQuantity: { gte: quantity } },
          data: { inventoryQuantity: { decrement: quantity } },
        });
        if (decremented.count === 0) {
          const latest = await tx.productVariant.findUnique({ where: { id: variantId } });
          throw new InStoreSaleError("outOfStock", {
            title: variant.product.title,
            size: variant.size,
            color: variant.color,
            available: latest?.inventoryQuantity ?? 0,
          });
        }

        const bestSale = getBestSaleForProduct(
          sales,
          {
            brandId: variant.product.brandId,
            collectionIds: variant.product.collections.map((c) => c.collectionId),
          },
          now
        );
        const { priceCents, compareAtCents } = getSaleAdjustedPriceCents(
          effectivePriceCents(variant.product.basePriceCents, variant.priceOverrideCents),
          bestSale
        );

        items.push({
          productId: variant.product.id,
          variantId,
          titleSnapshot: variant.product.title,
          size: variant.size,
          color: variant.color,
          priceCents,
          compareAtPriceCentsSnapshot: compareAtCents,
          costCentsSnapshot: variant.costCents,
          quantity,
        });
      }

      const itemsSubtotalCents = calculateSubtotalCents(items);
      // An amount discount is checked against the limit here, once the real
      // subtotal (from database prices) is known.
      if (
        data.discountAmountCents !== undefined &&
        data.discountAmountCents > maxDiscountCents(itemsSubtotalCents, maxDiscountPercent)
      ) {
        throw new InStoreSaleError("discountTooHigh");
      }
      const { subtotalCents, discountCents, totalCents } =
        data.discountAmountCents !== undefined
          ? calculatePosTotalsForAmount(itemsSubtotalCents, data.discountAmountCents)
          : calculatePosTotals(itemsSubtotalCents, data.discountPercent);
      // A percentage is kept only when one was chosen: an amount discount's
      // share is rarely a whole number, and receipts show the amount anyway.
      const discountPercentSnapshot =
        data.discountAmountCents === undefined && data.discountPercent > 0 ? data.discountPercent : null;

      const isCredit = data.paymentMethod === "credit";
      // Paid at the counter on a credit sale. Paying it all isn't a credit
      // sale: staff should choose cash or card instead.
      const creditPaidCents = isCredit ? (data.creditPaidCents ?? 0) : 0;
      if (isCredit && creditPaidCents >= totalCents) {
        throw new InStoreSaleError("creditPaidTooMuch");
      }

      const cashReceivedCents =
        data.paymentMethod === "cash" ? (data.cashReceivedCents ?? null) : null;
      const changeCents =
        cashReceivedCents === null ? null : calculateChangeCents(totalCents, cashReceivedCents);
      if (cashReceivedCents !== null && changeCents === null) {
        throw new InStoreSaleError("cashTooLow");
      }

      // Digits-only receipt number (see Order.receiptNumber). The sequence
      // isn't part of the Prisma schema, hence the raw query.
      const [{ next }] = await tx.$queryRaw<{ next: bigint }[]>`
        SELECT nextval('"Order_receiptNumber_seq"') AS next`;

      const order = await tx.order.create({
        data: {
          channel: "in_store",
          receiptNumber: Number(next),
          status: "delivered",
          userId: null,
          paymentMethod: data.paymentMethod,
          cashReceivedCents,
          subtotalCents,
          discountCents,
          discountPercentSnapshot,
          // No address for a counter sale: only the optional customer
          // details go in, see Order.channel in schema.prisma.
          shippingName: data.customerName ?? "",
          shippingPhone: data.customerPhone ?? null,
          shippingLine1: "",
          shippingCity: "",
          localeSnapshot: data.locale ?? null,
          // Rung up by an admin at the counter: nothing "new" to review.
          viewedByAdminAt: now,
          soldByUserId: seller.id,
          items: { createMany: { data: items } },
          ...(creditPaidCents > 0
            ? {
                creditPayments: {
                  create: {
                    amountCents: creditPaidCents,
                    method: data.creditPaidMethod ?? "cash",
                    receivedByUserId: seller.id,
                  },
                },
              }
            : {}),
        },
      });

      await logAudit(
        {
          actorUserId: seller.id,
          action: "order.in_store_sale",
          targetType: "Order",
          targetId: order.id,
          metadata: {
            totalCents,
            paymentMethod: data.paymentMethod,
            lines: items.length,
            discountPercent: discountPercentSnapshot,
            discountAmountCents: data.discountAmountCents ?? null,
            discountCents,
            ...(isCredit
              ? { creditPaidCents, creditPaidMethod: creditPaidCents > 0 ? (data.creditPaidMethod ?? "cash") : null }
              : {}),
          },
        },
        tx
      );

      return {
        orderId: order.id,
        receiptNumber: Number(next),
        totalCents,
        changeCents,
        creditOwedCents: isCredit ? totalCents - creditPaidCents : null,
      };
    });

    revalidatePath("/admin/orders");
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/debts");
    return { success: true, ...result };
  } catch (error) {
    if (error instanceof InStoreSaleError) {
      return {
        success: false,
        code: error.code,
        item: error.item,
        ...(error.code === "discountTooHigh" ? { maxDiscountPercent } : {}),
      };
    }
    throw error;
  }
}
