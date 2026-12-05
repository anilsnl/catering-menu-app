import { describe, expect, it } from "vitest";
import { formatPhone, toE164, whatsappLink } from "./phone.ts";

describe("toE164", () => {
  it.each([
    ["0532 123 45 67", "+905321234567"],
    ["(0532) 123-45-67", "+905321234567"],
    ["532 123 45 67", "+905321234567"],
    ["+90 532 123 45 67", "+905321234567"],
    ["0090 532 123 45 67", "+905321234567"],
    ["90 532 123 45 67", "+905321234567"],
    ["+90 (212) 555 01 02", "+902125550102"],
    ["0212 555 01 02", "+902125550102"],
    ["+49 30 1234567", "+49301234567"],
    ["+44 20 7946 0958", "+442079460958"],
    ["  +905321234567  ", "+905321234567"],
  ])("%s → %s", (input, expected) => {
    expect(toE164(input)).toBe(expected);
  });

  it.each([
    "",
    "   ",
    "abc",
    "0532 123 45", // too few digits
    "0532 123 45 678", // too many digits
    "+0 532 123 45 67", // a country code cannot start with 0
    "+1234567", // 7 digits: E.164 needs at least 8
    "+1234567890123456", // 16 digits: at most 15
    "12345",
    "+90 532 12a 45 67",
  ])("rejects %j", (input) => {
    expect(toE164(input)).toBeNull();
  });

  it("requires 10 national digits for Turkish numbers, with +90 as well", () => {
    expect(toE164("+90 532 123 45")).toBeNull();
    expect(toE164("+90 532 123 45 6789")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("groups Turkish numbers", () => {
    expect(formatPhone("+905321234567")).toBe("+90 532 123 45 67");
  });
  it("leaves other countries as is", () => {
    expect(formatPhone("+49301234567")).toBe("+49301234567");
  });
});

describe("whatsappLink", () => {
  it("builds wa.me/<number>?text=... (number without plus, encoded text)", () => {
    expect(whatsappLink("+905321234567", "Merhaba, bilgi almak istiyorum & teklif?")).toBe(
      "https://wa.me/905321234567?text=Merhaba%2C%20bilgi%20almak%20istiyorum%20%26%20teklif%3F",
    );
  });
  it("encodes Turkish characters as UTF-8", () => {
    expect(whatsappLink("+905321234567", "Şef")).toBe("https://wa.me/905321234567?text=%C5%9Eef");
  });
  it("omits text when there is no message", () => {
    expect(whatsappLink("+905321234567", "  ")).toBe("https://wa.me/905321234567");
    expect(whatsappLink("+905321234567")).toBe("https://wa.me/905321234567");
  });
  it("throws for a non-E.164 number", () => {
    expect(() => whatsappLink("05321234567")).toThrow();
  });
});
