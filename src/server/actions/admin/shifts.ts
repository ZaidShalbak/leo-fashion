"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/server/db";
import { requireStaff } from "@/server/auth";
import { logAudit } from "@/server/audit";
import { findShift, getShiftFigures } from "@/server/shifts";
import { businessDateOf } from "@/lib/businessDay";
import {
  deleteWithdrawalSchema,
  endShiftSchema,
  recordWithdrawalSchema,
  startShiftSchema,
  type EndShiftInput,
  type RecordWithdrawalInput,
  type StartShiftInput,
} from "@/lib/validators/shift";

// Error codes, translated in the shift panel (messages/*.json → AdminShift).
export type ShiftErrorCode =
  | "invalid"
  | "alreadyOpen"
  | "notFound"
  | "notYours"
  | "alreadyClosed"
  | "noShift"
  | "notAllowed";

export type StartShiftResult = { success: true; shiftId: string } | { success: false; code: ShiftErrorCode };
export type EndShiftResult =
  | { success: true; expectedCashCents: number; countedCashCents: number; differenceCents: number }
  | { success: false; code: ShiftErrorCode };

// Serializes shift changes: the shop has one drawer, so one open shift.
const SHIFT_LOCK = 7_301_001;

function revalidate() {
  revalidatePath("/admin");
  revalidatePath("/admin/day-report");
  revalidatePath("/pos");
  revalidatePath("/admin/reports");
}

/**
 * Starts a shift for the signed-in person with the cash counted in the
 * drawer. Refused while another shift is open: that one has to be ended
 * (counted) first.
 */
export async function startShift(input: StartShiftInput): Promise<StartShiftResult> {
  const user = await requireStaff();
  const parsed = startShiftSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };

  const now = new Date();
  const businessDate = businessDateOf(now);
  const shift = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHIFT_LOCK})`;
    const open = await tx.tillShift.findFirst({ where: { closedAt: null }, select: { id: true } });
    if (open) return null;
    const last = await tx.tillShift.findFirst({
      where: { businessDate },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    return tx.tillShift.create({
      data: {
        businessDate,
        number: (last?.number ?? 0) + 1,
        userId: user.id,
        openingCashCents: parsed.data.openingCashCents,
        openedAt: now,
      },
    });
  });
  if (!shift) return { success: false, code: "alreadyOpen" };

  await logAudit({
    actorUserId: user.id,
    action: "shift.start",
    targetType: "TillShift",
    targetId: shift.id,
    metadata: { businessDate, number: shift.number, openingCashCents: shift.openingCashCents },
  });
  revalidate();
  return { success: true, shiftId: shift.id };
}

/**
 * Ends a shift with the cash counted in the drawer, against what it should
 * hold (opening + cash sales − cash refunds − cash paid out while it was
 * open). Only the person on the shift or an admin can end it; an admin can
 * also correct the count of an ended shift.
 */
export async function endShift(input: EndShiftInput): Promise<EndShiftResult> {
  const user = await requireStaff();
  const parsed = endShiftSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { shiftId, countedCashCents, note } = parsed.data;
  const isAdmin = user.role === "admin";

  const shift = await findShift(shiftId);
  if (!shift) return { success: false, code: "notFound" };
  if (!isAdmin && shift.userId !== user.id) return { success: false, code: "notYours" };
  if (shift.closedAt && !isAdmin) return { success: false, code: "alreadyClosed" };

  const closedAt = shift.closedAt ?? new Date();
  const figures = await getShiftFigures(shift.openedAt, closedAt);
  const expectedCashCents = shift.openingCashCents + figures.cashNetCents;

  const updated = await db.tillShift.updateMany({
    where: { id: shift.id, closedAt: shift.closedAt },
    data: {
      countedCashCents,
      expectedCashCents,
      note: note ?? null,
      closedAt,
      closedByUserId: user.id,
    },
  });
  if (updated.count === 0) return { success: false, code: "alreadyClosed" };

  const differenceCents = countedCashCents - expectedCashCents;
  await logAudit({
    actorUserId: user.id,
    action: shift.closedAt ? "shift.recount" : "shift.end",
    targetType: "TillShift",
    targetId: shift.id,
    metadata: { businessDate: shift.businessDate, number: shift.number, countedCashCents, expectedCashCents, differenceCents },
  });
  revalidate();
  return { success: true, expectedCashCents, countedCashCents, differenceCents };
}

export type WithdrawalResult = { success: true; withdrawalId: string } | { success: false; code: ShiftErrorCode };

/**
 * After an owner changes what went in or out of an ended shift, its
 * expected cash is worked out again over the same window; the count stays.
 */
async function refreshEndedShift(shiftId: string) {
  const shift = await db.tillShift.findUnique({ where: { id: shiftId } });
  if (!shift?.closedAt) return;
  const figures = await getShiftFigures(shift.openedAt, shift.closedAt);
  await db.tillShift.update({
    where: { id: shift.id },
    data: { expectedCashCents: shift.openingCashCents + figures.cashNetCents },
  });
}

/**
 * Records cash the owner takes out of the drawer (سحب). It goes into the
 * open shift, so that shift expects less cash; it isn't an expense, so
 * profit doesn't change. With no shift open it's refused, so it can't fall
 * between shifts; an admin can put it into an ended shift instead (dated
 * just before that shift ended), which updates that shift's expected cash.
 */
export async function recordWithdrawal(input: RecordWithdrawalInput): Promise<WithdrawalResult> {
  const user = await requireStaff();
  const parsed = recordWithdrawalSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { amountCents, note, shiftId } = parsed.data;

  let createdAt = new Date();
  let businessDate = businessDateOf(createdAt);
  let endedShiftId: string | null = null;
  if (shiftId) {
    const shift = await findShift(shiftId);
    if (!shift) return { success: false, code: "notFound" };
    if (shift.closedAt) {
      if (user.role !== "admin") return { success: false, code: "notAllowed" };
      // Just inside the shift's window [openedAt, closedAt).
      createdAt = new Date(Math.max(shift.openedAt.getTime(), shift.closedAt.getTime() - 1));
      businessDate = shift.businessDate;
      endedShiftId = shift.id;
    }
  } else {
    const open = await db.tillShift.findFirst({ where: { closedAt: null }, select: { id: true } });
    if (!open) return { success: false, code: "noShift" };
  }

  const withdrawal = await db.cashWithdrawal.create({
    data: { amountCents, note: note ?? null, businessDate, createdAt, recordedByUserId: user.id },
  });
  if (endedShiftId) await refreshEndedShift(endedShiftId);

  await logAudit({
    actorUserId: user.id,
    action: "cash.withdraw",
    targetType: "CashWithdrawal",
    targetId: withdrawal.id,
    metadata: { amountCents, businessDate, note: note ?? null, intoEndedShift: endedShiftId },
  });
  revalidate();
  return { success: true, withdrawalId: withdrawal.id };
}

/** Deletes a withdrawal recorded by mistake (admin only). */
export async function deleteWithdrawal(input: { withdrawalId: string }): Promise<WithdrawalResult> {
  const user = await requireStaff();
  if (user.role !== "admin") return { success: false, code: "notAllowed" };
  const parsed = deleteWithdrawalSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };

  const withdrawal = await db.cashWithdrawal.findUnique({ where: { id: parsed.data.withdrawalId } });
  if (!withdrawal) return { success: false, code: "notFound" };
  await db.cashWithdrawal.delete({ where: { id: withdrawal.id } });
  const shift = await db.tillShift.findFirst({
    where: { openedAt: { lte: withdrawal.createdAt }, closedAt: { gt: withdrawal.createdAt } },
    select: { id: true },
  });
  if (shift) await refreshEndedShift(shift.id);

  await logAudit({
    actorUserId: user.id,
    action: "cash.withdraw.delete",
    targetType: "CashWithdrawal",
    targetId: withdrawal.id,
    metadata: { amountCents: withdrawal.amountCents, businessDate: withdrawal.businessDate },
  });
  revalidate();
  return { success: true, withdrawalId: withdrawal.id };
}
