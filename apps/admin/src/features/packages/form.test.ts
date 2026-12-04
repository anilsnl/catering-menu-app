import { describe, expect, it } from "vitest";
import {
  emptyForm,
  errorKey,
  formFromPackage,
  isSameForm,
  packageValues,
  rulesPayload,
  validateForm,
} from "./form.ts";

const locales = ["tr", "en"] as const;
const categories = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

describe("paket formu", () => {
  it("yeni pakette her kategori 1 seçenekle başlar, adlar boş", () => {
    expect(emptyForm(locales, categories)).toEqual({
      name: { tr: "", en: "" },
      description: { tr: "", en: "" },
      coverPath: null,
      rules: { 1: 1, 2: 1, 3: 1, 4: 1 },
    });
  });

  it("var olan paketten form: kuralı olmayan kategori 0 (sunulmaz)", () => {
    const form = formFromPackage(
      {
        name_i18n: { tr: "Standart", en: "Standard" },
        description_i18n: { tr: "Klasik" },
        cover_path: "abc",
        package_rules: [
          { category_id: 1, option_count: 2 },
          { category_id: 2, option_count: 3 },
        ],
      },
      locales,
      categories,
    );
    expect(form).toEqual({
      name: { tr: "Standart", en: "Standard" },
      description: { tr: "Klasik", en: "" },
      coverPath: "abc",
      rules: { 1: 2, 2: 3, 3: 0, 4: 0 },
    });
  });

  it("zorunlu olan yalnızca varsayılan dilin adı", () => {
    const form = emptyForm(locales, categories);
    expect(validateForm(form, "tr")).toEqual({ name: "required" });
    expect(validateForm({ ...form, name: { tr: "  ", en: "Standard" } }, "tr")).toEqual({ name: "required" });
    expect(validateForm({ ...form, name: { tr: "Standart", en: "" } }, "tr")).toEqual({});
  });

  it("satır değerleri: boşluklar kırpılır, boş diller yazılmaz", () => {
    const form = {
      ...emptyForm(locales, categories),
      name: { tr: " Standart ", en: "" },
      description: { tr: "", en: " Classic " },
      coverPath: "abc",
    };
    expect(packageValues(form)).toEqual({
      name_i18n: { tr: "Standart" },
      description_i18n: { en: "Classic" },
      cover_path: "abc",
    });
  });

  it("kural farkı: 0 olanlar silinir, diğerleri pick_count 1 ile yazılır", () => {
    expect(rulesPayload("p1", { 1: 2, 2: 0, 3: 1, 4: 0 })).toEqual({
      upsert: [
        { package_id: "p1", category_id: 1, option_count: 2, pick_count: 1 },
        { package_id: "p1", category_id: 3, option_count: 1, pick_count: 1 },
      ],
      remove: [2, 4],
    });
  });

  it("değişiklik algılama", () => {
    const a = emptyForm(locales, categories);
    expect(isSameForm(a, emptyForm(locales, categories))).toBe(true);
    expect(isSameForm(a, { ...a, rules: { ...a.rules, 2: 3 } })).toBe(false);
    expect(isSameForm(a, { ...a, name: { ...a.name, en: "x" } })).toBe(false);
    expect(isSameForm(a, { ...a, coverPath: "k" })).toBe(false);
  });
});

describe("sunucu hatası → sözlük anahtarı", () => {
  it("23503 (firma bağlı) kullanımda", () => {
    expect(errorKey({ code: "23503" })).toBe("inUse");
  });
  it("42501 ve RLS yetki hatası", () => {
    expect(errorKey({ code: "42501" })).toBe("forbidden");
  });
  it("diğerleri genel hata", () => {
    expect(errorKey({ code: "XX000" })).toBe("generic");
    expect(errorKey(new TypeError("Failed to fetch"))).toBe("generic");
  });
});
