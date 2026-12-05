import { describe, expect, it } from "vitest";
import { errorKey } from "./errors.ts";

describe("sunucu hatası → sözlük anahtarı", () => {
  it("bilinen ipuçları", () => {
    for (const hint of [
      "menu_locked",
      "week_not_empty",
      "menu_published",
      "source_empty",
      "category_mismatch",
      "dish_inactive",
      "past_day",
      "day_locked",
    ]) {
      expect(errorKey({ hint, code: "P0001", message: "x" })).toBe(`admin.weeklyMenu.errors.${hint}`);
    }
  });

  it("aynı gün aynı yemek (tekil kısıt) ve yetki", () => {
    expect(errorKey({ code: "23505", message: "duplicate" })).toBe("admin.weeklyMenu.errors.duplicate");
    expect(errorKey({ code: "42501", message: "denied" })).toBe("admin.weeklyMenu.errors.forbidden");
  });

  it("bilinmeyen hata genel mesaj", () => {
    expect(errorKey({ hint: "baska", code: "P0001", message: "x" })).toBe("admin.weeklyMenu.errors.generic");
    expect(errorKey(new Error("ağ"))).toBe("admin.weeklyMenu.errors.generic");
    expect(errorKey(null)).toBe("admin.weeklyMenu.errors.generic");
  });
});
