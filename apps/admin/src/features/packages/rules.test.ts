import { describe, expect, it } from "vitest";
import { checkDay, dayIsComplete, offeredCategoryCount, totalOptions } from "./rules.ts";

const SOUP = 1;
const MAIN = 2;
const SIDE = 3;
const DESSERT = 4;

const rules = [
  { category_id: SOUP, option_count: 2 },
  { category_id: MAIN, option_count: 3 },
  { category_id: SIDE, option_count: 2 },
];

const item = (category_id: number, dish_id: string) => ({ category_id, dish_id });

describe("checkDay: paket kuralına göre günün eksik/fazla hesabı", () => {
  it("kural sayısı kadar yemek varsa her kategori tamam", () => {
    const items = [
      item(SOUP, "s1"),
      item(SOUP, "s2"),
      item(MAIN, "m1"),
      item(MAIN, "m2"),
      item(MAIN, "m3"),
      item(SIDE, "y1"),
      item(SIDE, "y2"),
    ];
    const checks = checkDay(rules, items);
    expect(checks).toEqual([
      { categoryId: SOUP, expected: 2, actual: 2, delta: 0, status: "ok" },
      { categoryId: MAIN, expected: 3, actual: 3, delta: 0, status: "ok" },
      { categoryId: SIDE, expected: 2, actual: 2, delta: 0, status: "ok" },
    ]);
    expect(dayIsComplete(checks)).toBe(true);
  });

  it("eksik kategori negatif fark, fazla kategori pozitif fark verir", () => {
    const checks = checkDay(rules, [
      item(SOUP, "s1"),
      item(MAIN, "m1"),
      item(MAIN, "m2"),
      item(MAIN, "m3"),
      item(MAIN, "m4"),
    ]);
    expect(checks).toEqual([
      { categoryId: SOUP, expected: 2, actual: 1, delta: -1, status: "missing" },
      { categoryId: MAIN, expected: 3, actual: 4, delta: 1, status: "extra" },
      { categoryId: SIDE, expected: 2, actual: 0, delta: -2, status: "missing" },
    ]);
    expect(dayIsComplete(checks)).toBe(false);
  });

  it("pakette kuralı olmayan kategorideki yemek fazladır (beklenen 0) ve sona eklenir", () => {
    const checks = checkDay(rules, [item(DESSERT, "t1"), item(SOUP, "s1"), item(SOUP, "s2")]);
    expect(checks.at(-1)).toEqual({ categoryId: DESSERT, expected: 0, actual: 1, delta: 1, status: "extra" });
    expect(checks.map((c) => c.categoryId)).toEqual([SOUP, MAIN, SIDE, DESSERT]);
  });

  it("aynı yemek aynı kategoride iki kez sayılmaz", () => {
    const [soup] = checkDay([{ category_id: SOUP, option_count: 2 }], [item(SOUP, "s1"), item(SOUP, "s1")]);
    expect(soup).toMatchObject({ actual: 1, status: "missing" });
  });

  it("kural değişince hesap da değişir (aynı menü, yeni kural)", () => {
    const items = [item(MAIN, "m1"), item(MAIN, "m2")];
    expect(checkDay([{ category_id: MAIN, option_count: 2 }], items)[0]?.status).toBe("ok");
    expect(checkDay([{ category_id: MAIN, option_count: 3 }], items)[0]?.status).toBe("missing");
    expect(checkDay([{ category_id: MAIN, option_count: 1 }], items)[0]?.status).toBe("extra");
  });

  it("kural yoksa ve menü boşsa uyarı yoktur", () => {
    expect(checkDay([], [])).toEqual([]);
    expect(dayIsComplete([])).toBe(true);
  });

  it("girdiyi değiştirmez", () => {
    const r = Object.freeze([Object.freeze({ category_id: SOUP, option_count: 1 })]);
    const i = Object.freeze([Object.freeze(item(SOUP, "s1"))]);
    expect(() => checkDay(r, i)).not.toThrow();
  });
});

describe("kart özeti", () => {
  it("günlük toplam seçenek ve sunulan kategori sayısı", () => {
    expect(totalOptions(rules)).toBe(7);
    expect(offeredCategoryCount(rules)).toBe(3);
    expect(offeredCategoryCount([...rules, { category_id: DESSERT, option_count: 0 }])).toBe(3);
  });
});
