import type { useTranslations } from "next-intl";

import type { BarcodeErrorCode } from "@/server/actions/admin/barcodes";

type Translator = ReturnType<typeof useTranslations<"AdminBarcodes">>;

/** Turns a barcode action's error code into a translated message. */
export function barcodeErrorMessage(
  t: Translator,
  code: BarcodeErrorCode,
  takenBy?: { productTitle: string; size: string; color: string }
): string {
  switch (code) {
    case "arabicKeyboard":
      return t("errorArabicKeyboard");
    case "notFound":
      return t("errorNotFound");
    case "taken":
      return takenBy
        ? t("errorTaken", { product: takenBy.productTitle, size: takenBy.size, color: takenBy.color })
        : t("errorTakenUnknown");
    case "invalid":
    default:
      return t("errorInvalid");
  }
}
