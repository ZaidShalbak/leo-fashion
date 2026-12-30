"use server";

import { revalidatePath } from "next/cache";
import type { OrderChannel, PaymentMethod } from "@prisma/client";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { getReturnWindowDays } from "@/server/settings";
import { logAudit } from "@/server/audit";
import { receiptLabel } from "@/server/receiptLabel";
import { normalizeBarcode } from "@/lib/barcode";
import { creditBalanceCents, splitReturnValue } from "@/lib/credit";
import {
  isWithinReturnWindow,
  lineNetCents,
  parseReceiptCode,
  refundCentsFor,
} from "@/lib/returns";
import {
  createReturnSchema,
  findSaleForReturnSchema,
  type CreateReturnInput,
} from "@/lib/validators/returns";

// Error codes, translated on the returns screen (messages/*.json → PosReturns).
export type ReturnErrorCode =
  | "invalid"
  | "notFound"
  | "notDelivered"
  | "windowExpired"
  | "tooMany";

export type ReturnableSale = {
  orderId: string;
  label: string;
  channel: OrderChannel;
  createdAt: string;
  paymentMethod: PaymentMethod | null;
  /** On a credit sale, what the customer still owes; null otherwise. */
  creditBalanceCents: number | null;
  discountPercent: number | null;
  customerName: string | null;
  /** Null when this user has no limit (admins). */
  windowDays: number | null;
  withinWindow: boolean;
  lines: {
    orderItemId: string;
    title: string;
    size: string;
    color: string;
    quantity: number;
    returnedQuantity: number;
    /** What the customer paid for the whole line, discount included. */
    netCents: number;
    /** False when the variant was deleted: nothing to put back on the shelf. */
    canRestock: boolean;
  }[];
};

export type FindSaleResult =
  | { success: true; sale: ReturnableSale }
  | { success: false; code: "invalid" | "notFound" };

/**
 * Finds a sale to return by its receipt barcode/number, or by the order
 * number for online orders and older counter sales.
 */
export async function findSaleForReturn(code: string): Promise<FindSaleResult> {
  const user = await requireStaff();
  const parsed = findSaleForReturnSchema.safeParse({ code });
  if (!parsed.success) return { success: false, code: "invalid" };

  const lookup = parseReceiptCode(normalizeBarcode(parsed.data.code).replace(/^#/, ""));
  if (!lookup) return { success: false, code: "invalid" };

  const include = {
    items: { orderBy: { id: "asc" as const } },
    creditPayments: { select: { amountCents: true } },
    returns: { select: { debtReducedCents: true } },
  };
  const order =
    lookup.kind === "receipt"
      ? await db.order.findUnique({ where: { receiptNumber: lookup.number }, include })
      : await db.order.findFirst({
          where: { id: { endsWith: lookup.suffix } },
          include,
          orderBy: { createdAt: "desc" },
        });
  if (!order) return { success: false, code: "notFound" };

  const windowDays = await getReturnWindowDays(user);
  const net = lineNetCents(order.items, order.discountCents);

  return {
    success: true,
    sale: {
      orderId: order.id,
      label: receiptLabel(order),
      channel: order.channel,
      createdAt: order.createdAt.toISOString(),
      paymentMethod: order.paymentMethod,
      creditBalanceCents:
        order.paymentMethod === "credit"
          ? creditBalanceCents(
              order.subtotalCents - order.discountCents,
              order.creditPayments.map((p) => p.amountCents),
              order.returns.map((r) => r.debtReducedCents)
            )
          : null,
      discountPercent: order.discountPercentSnapshot,
      customerName: order.shippingName || null,
      windowDays,
      withinWindow:
        windowDays === null || isWithinReturnWindow(order.createdAt, new Date(), windowDays),
      lines: order.items.map((item) => ({
        orderItemId: item.id,
        title: item.titleSnapshot,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        returnedQuantity: item.returnedQuantity,
        netCents: net.get(item.id) ?? 0,
        canRestock: item.variantId !== null,
      })),
    },
  };
}

export type CreateReturnResult =
  | {
      success: true;
      returnId: string;
      /** Value of what came back. */
      refundCents: number;
      /** Of that, what came off the customer's debt (credit sales). */
      debtReducedCents: number;
      /** Of that, what was handed back in cash or card. */
      paidOutCents: number;
    }
  | { success: false; code: ReturnErrorCode };

class ReturnError extends Error {
  constructor(public code: ReturnErrorCode) {
    super(code);
  }
}

/**
 * Takes items back from a delivered order and records the refund. Nothing
 * money-related comes from the screen: the refund is recomputed here from
 * the order's own snapshot (what was actually paid, discount included),
 * and each line's returned count advances with a conditional update so two
 * returns racing for the same units can't both succeed.
 */
export async function createReturn(input: CreateReturnInput): Promise<CreateReturnResult> {
  const user = await requireStaff();
  const parsed = createReturnSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const data = parsed.data;
  const windowDays = await getReturnWindowDays(user);

  try {
    const result = await db.$transaction(async (tx) => {
      // Locked so a credit payment recorded at the same moment can't count
      // against the same balance (see recordCreditPayment).
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${data.orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: data.orderId },
        include: {
          items: true,
          creditPayments: { select: { amountCents: true } },
          returns: { select: { debtReducedCents: true } },
        },
      });
      if (!order) throw new ReturnError("notFound");
      if (order.status !== "delivered") throw new ReturnError("notDelivered");
      if (windowDays !== null && !isWithinReturnWindow(order.createdAt, new Date(), windowDays)) {
        throw new ReturnError("windowExpired");
      }

      const net = lineNetCents(order.items, order.discountCents);
      const items: { orderItemId: string; quantity: number; refundCents: number; restocked: boolean }[] = [];

      for (const line of data.lines) {
        const item = order.items.find((i) => i.id === line.orderItemId);
        if (!item) throw new ReturnError("invalid");

        const claimed = await tx.orderItem.updateMany({
          where: { id: item.id, returnedQuantity: { lte: item.quantity - line.quantity } },
          data: { returnedQuantity: { increment: line.quantity } },
        });
        if (claimed.count === 0) throw new ReturnError("tooMany");
        // Re-read: another return may have committed since `order` was loaded.
        const latest = await tx.orderItem.findUniqueOrThrow({ where: { id: item.id } });
        const alreadyReturned = latest.returnedQuantity - line.quantity;

        const restocked = line.restock && item.variantId !== null;
        if (restocked && item.variantId) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { inventoryQuantity: { increment: line.quantity } },
          });
        }

        items.push({
          orderItemId: item.id,
          quantity: line.quantity,
          refundCents: refundCentsFor(net.get(item.id) ?? 0, item.quantity, alreadyReturned, line.quantity),
          restocked,
        });
      }

      const refundCents = items.reduce((sum, item) => sum + item.refundCents, 0);
      const owedCents =
        order.paymentMethod === "credit"
          ? creditBalanceCents(
              order.subtotalCents - order.discountCents,
              order.creditPayments.map((p) => p.amountCents),
              order.returns.map((r) => r.debtReducedCents)
            )
          : 0;
      const { debtReducedCents, paidOutCents } = splitReturnValue(refundCents, owedCents);
      const created = await tx.return.create({
        data: {
          orderId: order.id,
          processedByUserId: user.id,
          refundMethod: data.refundMethod,
          refundCents,
          debtReducedCents,
          note: data.note ?? null,
          items: { createMany: { data: items } },
        },
      });

      await logAudit(
        {
          actorUserId: user.id,
          action: "order.return",
          targetType: "Order",
          targetId: order.id,
          metadata: {
            returnId: created.id,
            refundCents,
            debtReducedCents,
            paidOutCents,
            refundMethod: data.refundMethod,
            units: items.reduce((sum, item) => sum + item.quantity, 0),
            restockedUnits: items.filter((i) => i.restocked).reduce((sum, i) => sum + i.quantity, 0),
          },
        },
        tx
      );

      return { returnId: created.id, refundCents, debtReducedCents, paidOutCents };
    });

    revalidatePath("/admin/orders");
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/day-report");
    revalidatePath("/admin/debts");
    return { success: true, ...result };
  } catch (error) {
    if (error instanceof ReturnError) return { success: false, code: error.code };
    throw error;
  }
}
