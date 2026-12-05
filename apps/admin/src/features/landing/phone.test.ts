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
    "0532 123 45", // eksik hane
    "0532 123 45 678", // fazla hane
    "+0 532 123 45 67", // ülke kodu 0 ile başlamaz
    "+1234567", // 7 hane: E.164 en az 8
    "+1234567890123456", // 16 hane: en fazla 15
    "12345",
    "+90 532 12a 45 67",
  ])("geçersiz: %j", (input) => {
    expect(toE164(input)).toBeNull();
  });

  it("Türkiye numarası 10 haneli olmalı (+90 ile de)", () => {
    expect(toE164("+90 532 123 45")).toBeNull();
    expect(toE164("+90 532 123 45 6789")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("Türkiye numarasını gruplar", () => {
    expect(formatPhone("+905321234567")).toBe("+90 532 123 45 67");
  });
  it("diğer ülkeler olduğu gibi", () => {
    expect(formatPhone("+49301234567")).toBe("+49301234567");
  });
});

describe("whatsappLink", () => {
  it("wa.me/<numara>?text=... (artısız numara, kodlanmış metin)", () => {
    expect(whatsappLink("+905321234567", "Merhaba, bilgi almak istiyorum & teklif?")).toBe(
      "https://wa.me/905321234567?text=Merhaba%2C%20bilgi%20almak%20istiyorum%20%26%20teklif%3F",
    );
  });
  it("Türkçe karakterler UTF-8 ile kodlanır", () => {
    expect(whatsappLink("+905321234567", "Şef")).toBe("https://wa.me/905321234567?text=%C5%9Eef");
  });
  it("mesaj yoksa yalnızca numara", () => {
    expect(whatsappLink("+905321234567", "  ")).toBe("https://wa.me/905321234567");
    expect(whatsappLink("+905321234567")).toBe("https://wa.me/905321234567");
  });
  it("E.164 olmayan numarada hata", () => {
    expect(() => whatsappLink("05321234567")).toThrow();
  });
});
