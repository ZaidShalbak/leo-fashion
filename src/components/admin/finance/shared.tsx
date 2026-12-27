import { formatPriceCents } from "@/components/storefront/PriceDisplay";
import { cn } from "@/lib/utils";
import type { FinanceErrorCode } from "@/server/actions/admin/finance";

export const selectClass =
  "border-input h-10 w-full rounded-lg border bg-white px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/** A shekel amount, kept left-to-right inside Arabic text. */
export function Money({
  cents,
  negative,
  className,
}: {
  cents: number;
  negative?: boolean;
  className?: string;
}) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {(negative && cents > 0) || cents < 0 ? "−" : ""}
      {formatPriceCents(Math.abs(cents))}
    </span>
  );
}

/** Message key (AdminFinance namespace) for a server action error code. */
export function financeErrorKey(code: FinanceErrorCode): string {
  return `error_${code}`;
}

/** A shop day ("YYYY-MM-DD") in the admin's language, e.g. "27 Dec 2026". */
export function formatShopDate(
  date: string,
  locale: string,
  style: "medium" | "full" = "medium"
): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-PS-u-nu-latn" : "en-GB", {
    dateStyle: style,
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}
