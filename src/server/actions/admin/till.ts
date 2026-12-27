"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { getDayReport } from "@/server/dayReport";
import { businessDateOf } from "@/lib/businessDay";
import {
  closeTillSchema,
  openTillSchema,
  type CloseTillInput,
  type OpenTillInput,
} from "@/lib/validators/till";

// Error codes, translated on the day report page (messages/*.json → AdminDayReport).
export type TillErrorCode = "invalid" | "notToday" | "notOpen" | "alreadyClosed";
export type TillResult = { success: true } | { success: false; code: TillErrorCode };

/**
 * Records the cash in the drawer at the start of a shop day. Staff can
 * only open today's till; admins can fix any day's opening amount until
 * it's closed.
 */
export async function openTill(input: OpenTillInput): Promise<TillResult> {
  const user = await requireStaff();
  const parsed = openTillSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { date, openingCashCents } = parsed.data;
  if (user.role !== "admin" && date !== businessDateOf(new Date())) {
    return { success: false, code: "notToday" };
  }

  const existing = await db.tillDay.findUnique({ where: { businessDate: date } });
  if (existing?.closedAt) return { success: false, code: "alreadyClosed" };

  const till = await db.tillDay.upsert({
    where: { businessDate: date },
    create: { businessDate: date, openingCashCents, openedByUserId: user.id },
    update: { openingCashCents },
  });
  await logAudit({
    actorUserId: user.id,
    action: "till.open",
    targetType: "TillDay",
    targetId: till.id,
    metadata: { date, openingCashCents },
  });

  revalidatePath("/admin/day-report");
  return { success: true };
}

/**
 * Closes a shop day: saves the counted cash against what the drawer
 * should hold (opening cash + cash sales − cash refunds − cash paid out for
 * expenses and suppliers, as of now). Staff close today's till once; an admin can close any day, or close it again
 * to correct a count.
 */
export async function closeTill(input: CloseTillInput): Promise<TillResult> {
  const user = await requireStaff();
  const parsed = closeTillSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { date, countedCashCents, note } = parsed.data;
  const isAdmin = user.role === "admin";
  if (!isAdmin && date !== businessDateOf(new Date())) {
    return { success: false, code: "notToday" };
  }

  const till = await db.tillDay.findUnique({ where: { businessDate: date } });
  if (!till) return { success: false, code: "notOpen" };
  if (till.closedAt && !isAdmin) return { success: false, code: "alreadyClosed" };

  const report = await getDayReport(date);
  const expectedCashCents = till.openingCashCents + report.cashNetCents;

  await db.tillDay.update({
    where: { id: till.id },
    data: {
      countedCashCents,
      expectedCashCents,
      note: note ?? null,
      closedAt: new Date(),
      closedByUserId: user.id,
    },
  });
  await logAudit({
    actorUserId: user.id,
    action: "till.close",
    targetType: "TillDay",
    targetId: till.id,
    metadata: {
      date,
      countedCashCents,
      expectedCashCents,
      differenceCents: countedCashCents - expectedCashCents,
    },
  });

  revalidatePath("/admin/day-report");
  return { success: true };
}
