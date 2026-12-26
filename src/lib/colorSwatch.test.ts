import { describe, expect, it } from "vitest";

import { colorSwatchValue } from "./colorSwatch";

describe("colorSwatchValue", () => {
  it("keeps plain CSS names and aliases", () => {
    expect(colorSwatchValue("Black")).toBe("black");
    expect(colorSwatchValue("Heather Grey")).toBe("#9CA3AF");
    expect(colorSwatchValue("#123456")).toBe("#123456");
  });

  it("knows Jack & Jones colour names", () => {
    expect(colorSwatchValue("Navy Blazer")).toBe("#282D3C");
    expect(colorSwatchValue("Moonbeam")).toBe("#CDC6BD");
  });

  it("finds a known colour inside a longer name", () => {
    expect(colorSwatchValue("Jjbowie Navy Blazer")).toBe("#282D3C");
    expect(colorSwatchValue("Bowie Deep Lichen Green")).toBe("green");
    expect(colorSwatchValue("Dark Navy")).toBe("#1F2A44");
  });

  it("reads Arabic colour names", () => {
    expect(colorSwatchValue("كحلي")).toBe("#1F2A44");
    expect(colorSwatchValue("أسود")).toBe("black");
  });

  it("maps American Eagle colour codes to their family", () => {
    expect(colorSwatchValue("001")).toBe("#2B2B2B");
    expect(colorSwatchValue("410")).toBe("#2F4A73");
    expect(colorSwatchValue("915")).toBeNull();
  });

  it("returns null for names it can't place", () => {
    expect(colorSwatchValue("Standard")).toBeNull();
    expect(colorSwatchValue("Bowie")).toBeNull();
  });
});
