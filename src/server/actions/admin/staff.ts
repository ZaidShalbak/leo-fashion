"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/server/db";
import { createSupabaseAdminClient, requireAdmin } from "@/server/auth";
import { logAudit } from "@/server/audit";
import {
  addStaffMemberSchema,
  removeStaffAccessSchema,
  type AddStaffMemberInput,
  type RemoveStaffAccessInput,
} from "@/lib/validators/staff";

// Error codes, translated on /admin/staff (messages/*.json → AdminStaff).
export type StaffErrorCode =
  | "invalid"
  | "alreadyStaff"
  | "isAdmin"
  | "emailInUse"
  | "createFailed"
  | "notStaff";

export type AddStaffMemberResult =
  | { success: true; promoted: boolean }
  | { success: false; code: StaffErrorCode };

export type RemoveStaffAccessResult = { success: true } | { success: false; code: StaffErrorCode };

/**
 * Gives a shop employee a staff account. If the email already belongs to
 * a customer account, that account is promoted to staff (keeping its own
 * password); otherwise a new, already-confirmed sign-in is created with
 * the given password, the same way sign-up does it.
 */
export async function addStaffMember(input: AddStaffMemberInput): Promise<AddStaffMemberResult> {
  const admin = await requireAdmin();

  const parsed = addStaffMemberSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };
  const { name, email, password } = parsed.data;

  // Sign-up stores emails as typed, so match regardless of case.
  const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  let userId: string;
  let promoted = false;

  if (existing) {
    if (existing.role === "admin") return { success: false, code: "isAdmin" };
    if (existing.role === "staff") return { success: false, code: "alreadyStaff" };
    await db.user.update({
      where: { id: existing.id },
      data: { role: "staff", name: existing.name ?? name },
    });
    userId = existing.id;
    promoted = true;
  } else {
    const { data: created, error } = await createSupabaseAdminClient().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });
    if (error || !created.user) {
      // A sign-in with this email exists without an app account (e.g. a
      // half-finished sign-up): don't guess, ask for another email.
      return {
        success: false,
        code: error?.message && /already/i.test(error.message) ? "emailInUse" : "createFailed",
      };
    }
    const user = await db.user.create({
      data: { supabaseId: created.user.id, email, name, role: "staff" },
    });
    userId = user.id;
  }

  await logAudit({
    actorUserId: admin.id,
    action: "staff.add",
    targetType: "User",
    targetId: userId,
    metadata: { email, promoted },
  });

  revalidatePath("/admin/staff");
  return { success: true, promoted };
}

/**
 * Takes away staff access: the account becomes an ordinary customer
 * account (its past sales keep pointing at it). Takes effect on the
 * employee's next click, since every staff page and action re-checks the
 * role from the database.
 */
export async function removeStaffAccess(
  input: RemoveStaffAccessInput
): Promise<RemoveStaffAccessResult> {
  const admin = await requireAdmin();

  const parsed = removeStaffAccessSchema.safeParse(input);
  if (!parsed.success) return { success: false, code: "invalid" };

  const updated = await db.user.updateMany({
    where: { id: parsed.data.userId, role: "staff" },
    data: { role: "customer" },
  });
  if (updated.count === 0) return { success: false, code: "notStaff" };

  await logAudit({
    actorUserId: admin.id,
    action: "staff.remove",
    targetType: "User",
    targetId: parsed.data.userId,
  });

  revalidatePath("/admin/staff");
  return { success: true };
}
