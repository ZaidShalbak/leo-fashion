import { describe, expect, it } from "vitest";

import { businessDateOf, businessDayRange, isBusinessDate } from "./businessDay";

describe("businessDay", () => {
  it("validates calendar dates", () => {
    expect(isBusinessDate("2026-12-18")).toBe(true);
    expect(isBusinessDate("2026-02-30")).toBe(false);
    expect(isBusinessDate("18/12/2026")).toBe(false);
  });

  it("puts a sale just after local midnight on the shop's day, not UTC's", () => {
    // 00:30 in Palestine (UTC+2 in winter) is still the 17th in UTC.
    expect(businessDateOf(new Date("2026-12-17T22:30:00Z"))).toBe("2026-12-18");
  });

  it("covers a winter day from local midnight to local midnight", () => {
    const { start, end } = businessDayRange("2026-12-18");
    expect(start.toISOString()).toBe("2026-12-17T22:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-18T22:00:00.000Z");
  });

  it("uses summer time in summer", () => {
    const { start } = businessDayRange("2026-07-01");
    expect(start.toISOString()).toBe("2026-06-30T21:00:00.000Z");
  });
});
