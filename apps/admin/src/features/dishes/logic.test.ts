import { describe, expect, it } from "vitest";
import {
  ALLERGENS,
  TAGS,
  cleanI18n,
  daysBetween,
  deactivationMessage,
  filterDishes,
  lastUsedLabel,
  matchesQuery,
  normalizeSearch,
  splitByStatus,
  usageSummary,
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

describe("sabitler", () => {
  it("AB'nin 14 alerjeni ve dört etiket", () => {
    expect(ALLERGENS).toHaveLength(14);
    expect(TAGS).toEqual(["vegetarian", "vegan", "gluten_free", "spicy"]);
  });
});

describe("deactivation (#80)", () => {
  const row = (day: string, locked: boolean, selections: number, published = true) => ({
    day,
    package_id: "p",
    package_name_i18n: { tr: "Standart" },
    published,
    locked,
    selections,
  });

  it("counts only the choices of unlocked published days as deleted; a draft day keeps its choices", () => {
    expect(
      usageSummary([
        row("2026-12-08", false, 2),
        row("2026-12-09", false, 3, false),
        row("2026-12-07", true, 5),
      ]),
    ).toEqual({ rows: 3, selections: 10, locked: 1, removable: 2, removableSelections: 2 });
  });

  it("summarises upcoming usage; only unlocked days are removable", () => {
    expect(
      usageSummary([
        row("2026-12-08", false, 2),
        row("2026-12-08", false, 0, false),
        row("2026-12-07", true, 5),
      ]),
    ).toEqual({ rows: 3, selections: 7, locked: 1, removable: 2, removableSelections: 2 });
    expect(usageSummary([])).toEqual({
      rows: 0,
      selections: 0,
      locked: 0,
      removable: 0,
      removableSelections: 0,
    });
  });

  // Fake `t`: renders the key and its params so the test sees how the caller composes nested templates
  const t = (key: string, o: Record<string, unknown> = {}) =>
    `${key.replace("admin.dishes.deactivate.result.", "")}(${Object.entries(o)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(",")})`;

  it("remove: reports removed rows and choices, locked days in a separate clause", () => {
    expect(
      deactivationMessage(t, "Sütlaç", true, { removed_items: 3, removed_selections: 2, kept_locked: 1 }),
    ).toBe(
      "sentence(dish=Sütlaç,detail=removed(items=items(count=3),selections=selections(count=2)),locked=locked(count=1))",
    );
  });

  it("remove: omits choices when none were removed and the locked clause when nothing was locked", () => {
    expect(
      deactivationMessage(t, "Sütlaç", true, { removed_items: 2, removed_selections: 0, kept_locked: 0 }),
    ).toBe("sentenceShort(dish=Sütlaç,detail=removedItems(items=items(count=2)))");
  });

  it("remove: says nothing was removed when every day is locked", () => {
    expect(
      deactivationMessage(t, "Sütlaç", true, { removed_items: 0, removed_selections: 0, kept_locked: 2 }),
    ).toBe("sentence(dish=Sütlaç,detail=nothingRemoved(),locked=locked(count=2))");
  });

  it("keep: says the dish stays on the menus", () => {
    expect(
      deactivationMessage(t, "Sütlaç", false, { removed_items: 0, removed_selections: 0, kept_locked: 1 }),
    ).toBe("kept(dish=Sütlaç)");
  });
});
