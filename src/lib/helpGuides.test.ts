import { describe, expect, it } from "vitest";

import { getHelpGuides, HELP_GUIDE_IDS, HELP_PATHS, helpGuideIdsForPath } from "./helpGuides";

describe("help guides", () => {
  it("has unique ids, and every guide is written in both languages", () => {
    expect(new Set(HELP_GUIDE_IDS).size).toBe(HELP_GUIDE_IDS.length);
    for (const locale of ["ar", "en"]) {
      for (const guide of getHelpGuides(locale, true)) {
        expect(guide.title.trim()).not.toBe("");
        expect(guide.steps.length).toBeGreaterThan(0);
        for (const step of guide.steps) expect(step.trim()).not.toBe("");
      }
    }
    // Arabic text really is Arabic (a copy-paste of the English would pass the checks above).
    for (const guide of getHelpGuides("ar", true)) expect(guide.title).toMatch(/[\u0600-\u06FF]/);
  });

  it("hides owner-only guides from staff", () => {
    const staff = getHelpGuides("ar", false);
    expect(staff.some((g) => g.ownerOnly)).toBe(false);
    expect(staff.map((g) => g.id)).toContain("return");
    expect(getHelpGuides("ar", true).map((g) => g.id)).toContain("staff");
  });

  it("maps every page to guides that exist", () => {
    for (const [, ids] of HELP_PATHS) for (const id of ids) expect(HELP_GUIDE_IDS).toContain(id);
  });

  it("picks the guides for the longest matching path", () => {
    expect(helpGuideIdsForPath("/pos/returns")).toEqual(["return"]);
    expect(helpGuideIdsForPath("/pos")).toEqual(["sale", "credit", "shift", "withdraw", "reprint"]);
    expect(helpGuideIdsForPath("/admin/products/new")).toEqual(["addProduct"]);
    expect(helpGuideIdsForPath("/admin/products/abc/edit")[0]).toBe("photos");
    expect(helpGuideIdsForPath("/admin/orders/xyz")[0]).toBe("onlineOrders");
    expect(helpGuideIdsForPath("/admin/brands")).toEqual(["shift", "sale", "onlineOrders"]);
    expect(helpGuideIdsForPath("/admin/staffing")).toEqual(["shift", "sale", "onlineOrders"]);
    expect(helpGuideIdsForPath("/cart")).toEqual([]);
  });
});
