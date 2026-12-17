import { z } from "zod";

export const addStaffMemberSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email(),
  // Only used when a new sign-in has to be created; an existing customer
  // account promoted to staff keeps its own password.
  password: z.string().min(8).max(72),
});

export const removeStaffAccessSchema = z.object({
  userId: z.string().cuid(),
});

export type AddStaffMemberInput = z.infer<typeof addStaffMemberSchema>;
export type RemoveStaffAccessInput = z.infer<typeof removeStaffAccessSchema>;
