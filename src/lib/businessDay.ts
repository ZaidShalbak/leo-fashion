// The shop's calendar day. A counter sale at 00:30 Palestine time belongs
// to that day even though it's still the previous day in UTC, so day
// reports and till closings are always cut in the shop's own time zone.
export const SHOP_TIME_ZONE = "Asia/Hebron";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isBusinessDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** The shop's calendar day for an instant, as "YYYY-MM-DD". */
export function businessDateOf(instant: Date): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Minutes the shop's clock is ahead of UTC at a given instant. */
function offsetMinutesAt(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SHOP_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** The UTC instant at which the shop's local midnight starts a given day. */
function startOfBusinessDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const naive = Date.UTC(y, m - 1, d);
  // Two passes: the offset at a guess, then at the corrected instant, which
  // settles it even on a daylight-saving changeover day.
  let start = naive - offsetMinutesAt(new Date(naive)) * 60000;
  start = naive - offsetMinutesAt(new Date(start)) * 60000;
  return new Date(start);
}

/** [start, end) of a shop day, as UTC instants for database queries. */
export function businessDayRange(date: string): { start: Date; end: Date } {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return { start: startOfBusinessDate(date), end: startOfBusinessDate(next) };
}
