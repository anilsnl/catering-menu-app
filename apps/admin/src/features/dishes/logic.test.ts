import { describe, expect, it } from "vitest";
import {
  ALLERGENS,
  TAGS,
  cleanI18n,
  cropRect,
  daysBetween,
  filterDishes,
  lastUsedLabel,
  matchesQuery,
  normalizeSearch,
  splitByStatus,
  toHex,
  validateDish,
  type DishRow,
} from "./logic.ts";

const dish = (over: Partial<DishRow>): DishRow => ({
  id: "d1",
  category_id: 1,
  name_i18n: { tr: "Mercimek çorbası" },
  description_i18n: {},
  allergens: [],
  tags: [],
  image_path: null,
  is_active: true,
  ...over,
});

describe("Türkçe karakterden bağımsız arama", () => {
  it("normalizeSearch Türkçe harfleri ASCII'ye indirger ve küçültür", () => {
    expect(normalizeSearch("Sütlaç")).toBe("sutlac");
    expect(normalizeSearch("ŞİŞ KÖFTE")).toBe("sis kofte");
    expect(normalizeSearch("Iğdır  ılık")).toBe("igdir ilik");
    expect(normalizeSearch("Hünkâr beğendi")).toBe("hunkar begendi");
    expect(normalizeSearch("  çığ  ")).toBe("cig");
  });

  it('"sutlac" → "Sütlaç"', () => {
    expect(matchesQuery(dish({ name_i18n: { tr: "Sütlaç" } }), "sutlac")).toBe(true);
    expect(matchesQuery(dish({ name_i18n: { tr: "Sütlaç" } }), "SÜTLAÇ")).toBe(true);
    expect(matchesQuery(dish({ name_i18n: { tr: "Kazandibi" } }), "sutlac")).toBe(false);
  });

  it("her kelime adın bir yerinde geçmeli; tüm dillerdeki adlar aranır", () => {
    const d = dish({ name_i18n: { tr: "Fırında sebzeli tavuk", en: "Baked chicken" } });
    expect(matchesQuery(d, "tavuk firin")).toBe(true);
    expect(matchesQuery(d, "chicken")).toBe(true);
    expect(matchesQuery(d, "tavuk balik")).toBe(false);
    expect(matchesQuery(d, "   ")).toBe(true);
  });
});

describe("filtre ve ayrıştırma", () => {
  const list = [
    dish({ id: "a", category_id: 1, name_i18n: { tr: "Tarhana" } }),
    dish({ id: "b", category_id: 2, name_i18n: { tr: "İzmir köfte" } }),
    dish({ id: "c", category_id: 2, name_i18n: { tr: "Kuru fasulye" }, is_active: false }),
  ];

  it("kategori ve aramayla süzer", () => {
    expect(filterDishes(list, { categoryId: null, query: "" }).map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(filterDishes(list, { categoryId: 2, query: "" }).map((d) => d.id)).toEqual(["b", "c"]);
    expect(filterDishes(list, { categoryId: null, query: "izmir" }).map((d) => d.id)).toEqual(["b"]);
  });

  it("pasif yemekler ayrı listelenir", () => {
    const { active, inactive } = splitByStatus(list);
    expect(active.map((d) => d.id)).toEqual(["a", "b"]);
    expect(inactive.map((d) => d.id)).toEqual(["c"]);
  });
});

describe("son menü etiketi", () => {
  it("gün farkı", () => {
    expect(daysBetween("2026-12-04", "2026-12-04")).toBe(0);
    expect(daysBetween("2026-12-02", "2026-12-04")).toBe(2);
    expect(daysBetween("2026-12-07", "2026-12-04")).toBe(-3);
    // Yaz saati geçişinde de tam gün
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });

  it("yakın günler göreli, uzaklar tarih olarak yazılır", () => {
    expect(lastUsedLabel("2026-12-04", "2026-12-04", "tr")).toBe("bugün");
    expect(lastUsedLabel("2026-12-03", "2026-12-04", "tr")).toBe("dün");
    expect(lastUsedLabel("2026-12-02", "2026-12-04", "tr")).toBe("2 gün önce");
    expect(lastUsedLabel("2026-12-07", "2026-12-04", "tr")).toBe("3 gün sonra");
    expect(lastUsedLabel("2026-12-02", "2026-12-04", "en")).toBe("2 days ago");
    expect(lastUsedLabel("2026-10-15", "2026-12-04", "tr")).toBe("15 Eki");
    expect(lastUsedLabel("2025-10-15", "2026-12-04", "tr")).toBe("15 Eki 2025");
  });
});

describe("çevrilebilir alanlar", () => {
  it("boş dilleri atar, kırpar", () => {
    expect(cleanI18n({ tr: "  Pilav ", en: "  " })).toEqual({ tr: "Pilav" });
    expect(cleanI18n({})).toEqual({});
  });

  it("yalnızca varsayılan dilde ad zorunlu", () => {
    expect(validateDish({ name: { tr: "" }, categoryId: 1 }, "tr")).toEqual({ name: "required" });
    expect(validateDish({ name: { en: "Rice" }, categoryId: 1 }, "tr")).toEqual({ name: "required" });
    expect(validateDish({ name: { tr: "Pilav" }, categoryId: null }, "tr")).toEqual({ category: "required" });
    expect(validateDish({ name: { tr: "Pilav" }, categoryId: 3 }, "tr")).toEqual({});
  });
});

describe("kare kırpma", () => {
  it("varsayılan: ortadan en büyük kare", () => {
    expect(cropRect(1600, 1200, { zoom: 1, x: 0.5, y: 0.5 })).toEqual({ sx: 200, sy: 0, side: 1200 });
    expect(cropRect(1000, 1500, { zoom: 1, x: 0.5, y: 0.5 })).toEqual({ sx: 0, sy: 250, side: 1000 });
  });

  it("yakınlaştırma kareyi küçültür, konum boşluk içinde kalır", () => {
    expect(cropRect(1600, 1200, { zoom: 2, x: 0, y: 1 })).toEqual({ sx: 0, sy: 600, side: 600 });
    expect(cropRect(1600, 1200, { zoom: 2, x: 5, y: -1 })).toEqual({ sx: 1000, sy: 0, side: 600 });
  });
});

describe("sabitler", () => {
  it("AB'nin 14 alerjeni ve dört etiket", () => {
    expect(ALLERGENS).toHaveLength(14);
    expect(TAGS).toEqual(["vegetarian", "vegan", "gluten_free", "spicy"]);
  });

  it("içerik hash'i onaltılık", () => {
    expect(toHex(new Uint8Array([0, 15, 255]).buffer)).toBe("000fff");
  });
});
