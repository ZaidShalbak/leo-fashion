import { describe, expect, it } from "vitest";

import { creditBalanceCents, splitReturnValue } from "./credit";

describe("creditBalanceCents", () => {
  it("is the total less payments and returns", () => {
    expect(creditBalanceCents(28000, [])).toBe(28000);
    expect(creditBalanceCents(28000, [10000, 5000])).toBe(13000);
    expect(creditBalanceCents(28000, [10000], [8000])).toBe(10000);
  });

  it("never goes below zero", () => {
    expect(creditBalanceCents(10000, [6000], [8000])).toBe(0);
  });
});

describe("splitReturnValue", () => {
  it("takes a return off the debt first", () => {
    expect(splitReturnValue(15000, 28000)).toEqual({ debtReducedCents: 15000, paidOutCents: 0 });
    expect(splitReturnValue(15000, 5000)).toEqual({ debtReducedCents: 5000, paidOutCents: 10000 });
  });

  it("pays everything out when nothing is owed", () => {
    expect(splitReturnValue(15000, 0)).toEqual({ debtReducedCents: 0, paidOutCents: 15000 });
  });
});
