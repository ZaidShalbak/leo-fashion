import { describe, expect, it } from "vitest";

import { normalizeWhatsApp, whatsAppLink } from "./shop";
import { storeSettingsUpdateSchema } from "./validators/settings";

describe("normalizeWhatsApp", () => {
  it("keeps an international number as digits only", () => {
    expect(normalizeWhatsApp("+972 59-573 7545")).toBe("972595737545");
  });

  it("turns a local 05… mobile number into the 972 format", () => {
    expect(normalizeWhatsApp("0595737545")).toBe("972595737545");
  });
});

describe("whatsAppLink", () => {
  it("adds an encoded message when given", () => {
    expect(whatsAppLink("972595737545", "مرحبا ?")).toBe(
      "https://wa.me/972595737545?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%20%3F"
    );
  });
});

describe("storeSettingsUpdateSchema shop fields", () => {
  it("clears a blank field back to null", () => {
    const parsed = storeSettingsUpdateSchema.parse({ shopHours: "  " });
    expect(parsed.shopHours).toBeNull();
  });

  it("normalizes the WhatsApp number", () => {
    const parsed = storeSettingsUpdateSchema.parse({ shopWhatsApp: "059 573 7545" });
    expect(parsed.shopWhatsApp).toBe("972595737545");
  });

  it("refuses a map link that isn't https", () => {
    expect(storeSettingsUpdateSchema.safeParse({ shopMapsUrl: "javascript:alert(1)" }).success).toBe(false);
  });
});
