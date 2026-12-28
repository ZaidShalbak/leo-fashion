import "server-only";

import type { User } from "@prisma/client";

import { getOpenShift, getSuggestedOpeningCents } from "@/server/shifts";
import type { OpenShiftInfo } from "@/components/admin/ShiftControls";
import { SHOP_TIME_ZONE } from "@/lib/businessDay";

/** Props for <ShiftControls> for the signed-in person. */
export async function getShiftControlsProps(user: Pick<User, "id" | "role">, locale: string) {
  const [open, suggestedOpeningCents] = await Promise.all([getOpenShift(), getSuggestedOpeningCents()]);
  const shift: OpenShiftInfo | null = open
    ? {
        id: open.id,
        number: open.number,
        holder: open.holder,
        openedAtLabel: open.openedAt.toLocaleTimeString(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
          timeZone: SHOP_TIME_ZONE,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }),
        isMine: open.userId === user.id,
      }
    : null;
  return {
    shift,
    canEnd: shift !== null && (shift.isMine || user.role === "admin"),
    suggestedOpeningCents,
  };
}
