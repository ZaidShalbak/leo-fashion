import type { useTranslations } from "next-intl";

import type { StaffErrorCode } from "@/server/actions/admin/staff";

type Translator = ReturnType<typeof useTranslations<"AdminStaff">>;

/** Turns a staff action's error code into a translated message. */
export function staffErrorMessage(t: Translator, code: StaffErrorCode): string {
  switch (code) {
    case "alreadyStaff":
      return t("errorAlreadyStaff");
    case "isAdmin":
      return t("errorIsAdmin");
    case "emailInUse":
      return t("errorEmailInUse");
    case "createFailed":
      return t("errorCreateFailed");
    case "notStaff":
      return t("errorNotStaff");
    case "invalid":
    default:
      return t("errorInvalid");
  }
}
