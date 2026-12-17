// @vitest-environment node
//
// Integration tests against the real local dev database, same setup as
// pos.test.ts. The Supabase admin client (used to create a new sign-in)
// is mocked: this sandbox has no real Supabase project.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {} }),
}));

const authState = vi.hoisted(() => ({ supabaseId: null as string | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: authState.supabaseId ? { id: authState.supabaseId } : null },
        error: null,
      }),
    },
  }),
}));

const createUser = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { admin: { createUser } } }),
}));

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { db } = await import("@/server/db");
const { addStaffMember, removeStaffAccess } = await import("./staff");
const { updateStoreSettings } = await import("./settings");

function actAs(user: { supabaseId: string } | null) {
  authState.supabaseId = user?.supabaseId ?? null;
}

const stamp = Date.now();
const newEmail = `new-staff-test-${stamp}@example.com`;
let adminUser: { id: string; supabaseId: string };
let customerUser: { id: string; supabaseId: string; email: string };
let staffUser: { id: string; supabaseId: string };
let originalLimit: number | null = null;

beforeAll(async () => {
  adminUser = await db.user.create({
    data: { supabaseId: `test-admin-staff-${stamp}`, email: `admin-staff-test-${stamp}@example.com`, role: "admin" },
  });
  customerUser = await db.user.create({
    data: {
      supabaseId: `test-customer-staff-${stamp}`,
      email: `Customer-Staff-Test-${stamp}@example.com`,
      name: "Existing Customer",
      role: "customer",
    },
  });
  staffUser = await db.user.create({
    data: { supabaseId: `test-staff-staff-${stamp}`, email: `staff-staff-test-${stamp}@example.com`, role: "staff" },
  });
  originalLimit =
    (await db.storeSettings.findUnique({ where: { id: "singleton" } }))?.posMaxStaffDiscountPercent ?? null;
});

afterAll(async () => {
  const ids = [adminUser.id, customerUser.id, staffUser.id];
  await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
  await db.user.deleteMany({ where: { OR: [{ id: { in: ids } }, { email: newEmail }] } });
  await db.storeSettings
    .update({ where: { id: "singleton" }, data: { posMaxStaffDiscountPercent: originalLimit ?? 20 } })
    .catch(() => {});
  await db.$disconnect();
});

describe("addStaffMember", () => {
  it("is admin-only: staff and customers are redirected", async () => {
    for (const user of [staffUser, customerUser]) {
      actAs(user);
      await expect(
        addStaffMember({ name: "X", email: newEmail, password: "password123" })
      ).rejects.toMatchObject({ url: "/" });
    }
    expect(createUser).not.toHaveBeenCalled();
  });

  it("creates a new confirmed sign-in and a staff account", async () => {
    actAs(adminUser);
    createUser.mockResolvedValueOnce({ data: { user: { id: `test-new-staff-${stamp}` } }, error: null });
    expect(await addStaffMember({ name: "Sara", email: newEmail, password: "password123" })).toEqual({
      success: true,
      promoted: false,
    });
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: newEmail, password: "password123", email_confirm: true })
    );
    const user = await db.user.findUniqueOrThrow({ where: { email: newEmail } });
    expect(user).toMatchObject({ role: "staff", name: "Sara", supabaseId: `test-new-staff-${stamp}` });
  });

  it("promotes an existing customer account (email matched regardless of case) without a new sign-in", async () => {
    actAs(adminUser);
    createUser.mockClear();
    expect(
      await addStaffMember({ name: "Ignored", email: customerUser.email.toLowerCase(), password: "password123" })
    ).toEqual({ success: true, promoted: true });
    expect(createUser).not.toHaveBeenCalled();
    const user = await db.user.findUniqueOrThrow({ where: { id: customerUser.id } });
    expect(user).toMatchObject({ role: "staff", name: "Existing Customer" });
  });

  it("refuses existing staff and admin accounts, and bad input", async () => {
    actAs(adminUser);
    expect(await addStaffMember({ name: "S", email: newEmail, password: "password123" })).toEqual({
      success: false,
      code: "alreadyStaff",
    });
    const adminEmail = `admin-staff-test-${stamp}@example.com`;
    expect(await addStaffMember({ name: "A", email: adminEmail, password: "password123" })).toEqual({
      success: false,
      code: "isAdmin",
    });
    expect(await addStaffMember({ name: "", email: "nope", password: "short" })).toEqual({
      success: false,
      code: "invalid",
    });
  });

  it("reports an email that already has a sign-in but no account", async () => {
    actAs(adminUser);
    createUser.mockResolvedValueOnce({ data: { user: null }, error: { message: "User already registered" } });
    expect(
      await addStaffMember({ name: "Z", email: `orphan-staff-test-${stamp}@example.com`, password: "password123" })
    ).toEqual({ success: false, code: "emailInUse" });
  });
});

describe("removeStaffAccess", () => {
  it("is admin-only", async () => {
    actAs(staffUser);
    await expect(removeStaffAccess({ userId: staffUser.id })).rejects.toMatchObject({ url: "/" });
  });

  it("turns a staff account back into a customer account, once", async () => {
    actAs(adminUser);
    expect(await removeStaffAccess({ userId: staffUser.id })).toEqual({ success: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: staffUser.id } })).role).toBe("customer");
    expect(await removeStaffAccess({ userId: staffUser.id })).toEqual({ success: false, code: "notStaff" });
    // Never demotes an admin.
    expect(await removeStaffAccess({ userId: adminUser.id })).toEqual({ success: false, code: "notStaff" });
    expect((await db.user.findUniqueOrThrow({ where: { id: adminUser.id } })).role).toBe("admin");
  });
});

describe("staff discount limit setting", () => {
  it("lets admins set it within 0–100 and leaves other settings alone", async () => {
    actAs(adminUser);
    const before = await db.storeSettings.findUnique({ where: { id: "singleton" } });
    expect(await updateStoreSettings({ posMaxStaffDiscountPercent: 25 })).toEqual({ success: true });
    const after = await db.storeSettings.findUniqueOrThrow({ where: { id: "singleton" } });
    expect(after.posMaxStaffDiscountPercent).toBe(25);
    expect(after.salesPageVisible).toBe(before?.salesPageVisible ?? true);
    expect((await updateStoreSettings({ posMaxStaffDiscountPercent: 101 })).success).toBe(false);
  });

  it("can't be changed by staff", async () => {
    const staff = await db.user.findUniqueOrThrow({ where: { email: newEmail } });
    actAs(staff);
    await expect(updateStoreSettings({ posMaxStaffDiscountPercent: 100 })).rejects.toMatchObject({ url: "/" });
  });
});
