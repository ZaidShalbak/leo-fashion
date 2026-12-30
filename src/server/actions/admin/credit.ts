"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { creditBalanceCents } from "@/lib/credit";
import { recordCreditPaymentSchema, type RecordCreditPaymentInput } from "@/lib/validators/credit";

// Error codes, translated on the debts page (messages/*.json → AdminDebts).
export type CreditPaymentErrorCode = "invalid" | "notFound" | "notCredit" | "tooMuch";

export type RecordCreditPaymentResult =
  | { success: true; balanceCents: number }
  | { success: false; code: CreditPaymentErrorCode; balanceCents?: number };

class CreditPaymentError extends Error {
  constructor(
    public code: CreditPaymentErrorCode,
    public balanceCents?: number
  ) {
    super(code);
  }
}

/**
 * Records money a customer paid towards a credit sale. The sale's row is
 * locked (`FOR UPDATE`) while the balance is worked out, so two payments,
 * or a payment and a return, can't both count against the same amount.
 */
export async function recordCreditPayment(
  input: RecordCreditPaymentInput
): Promise<RecordCreditPaymentResult> {
  const user = await requireStaff();
  const parsed = recordCreditPaymentSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const data = parsed.data;

  try {
    const balanceCents = await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order" WHERE id = ${data.orderId} FOR UPDATE`;
      if (locked.length === 0) throw new CreditPaymentError("notFound");

      const order = await tx.order.findUniqueOrThrow({
        where: { id: data.orderId },
        include: {
          creditPayments: { select: { amountCents: true } },
          returns: { select: { debtReducedCents: true } },
        },
      });
      if (order.paymentMethod !== "credit") throw new CreditPaymentError("notCredit");

      const owed = creditBalanceCents(
        order.subtotalCents - order.discountCents,
        order.creditPayments.map((p) => p.amountCents),
        order.returns.map((r) => r.debtReducedCents)
      );
      if (data.amountCents > owed) throw new CreditPaymentError("tooMuch", owed);

      const payment = await tx.creditPayment.create({
        data: {
          orderId: order.id,
          amountCents: data.amountCents,
          method: data.method,
          note: data.note ?? null,
          receivedByUserId: user.id,
        },
      });
      await logAudit(
        {
          actorUserId: user.id,
          action: "credit.payment",
          targetType: "Order",
          targetId: order.id,
          metadata: {
            paymentId: payment.id,
            amountCents: data.amountCents,
            method: data.method,
            balanceBeforeCents: owed,
            balanceAfterCents: owed - data.amountCents,
          },
        },
        tx
      );
      return owed - data.amountCents;
    });

    revalidatePath("/admin/debts");
    revalidatePath("/admin/day-report");
    revalidatePath("/admin/orders");
    return { success: true, balanceCents };
  } catch (error) {
    if (error instanceof CreditPaymentError) {
      return { success: false, code: error.code, balanceCents: error.balanceCents };
    }
    throw error;
  }
}
