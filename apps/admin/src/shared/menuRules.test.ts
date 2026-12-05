// Paket kuralı → menü uyarısı (#73). Paketler (#13, `checkDay`) ve haftalık menü (#14, `menuWarnings`)
// testleri birleştirildi; iki tarafın bütün durumları burada.
import { describe, expect, it } from "vitest";
import { menuWarnings } from "./menuRules.ts";

const SOUP = 1;
const MAIN = 2;
const SIDE = 3;
const DESSERT = 4;
const MON = "2026-12-07";
const TUE = "2026-12-08";
const FRI = "2026-12-11";

const rules = [
  { category_id: SOUP, option_count: 2 },
  { category_id: MAIN, option_count: 3 },
  { category_id: DESSERT, option_count: 2 },
];

let seq = 0;
/** Bir günün kalemleri: kategori başına n farklı yemek. */
const items = (day: string, counts: Record<number, number>) =>
  Object.entries(counts).flatMap(([cat, n]) =>
    Array.from({ length: n }, () => ({ day, category_id: Number(cat), dish_id: `y${++seq}` })),
  );
const item = (day: string, category_id: number, dish_id: string) => ({ day, category_id, dish_id });

describe("paket kuralına göre menü uyarıları", () => {
  it("kural sayısı kadar yemek varsa uyarı yok", () => {
    expect(menuWarnings(rules, items(MON, { [SOUP]: 2, [MAIN]: 3, [DESSERT]: 2 }), [MON])).toEqual([]);
  });

  it("eksik kategori gün, kategori, gerçek ve beklenen sayıyla döner", () => {
    expect(menuWarnings(rules, items(FRI, { [SOUP]: 2, [MAIN]: 3 }), [FRI])).toEqual([
      { day: FRI, category_id: DESSERT, kind: "missing", count: 0, expected: 2 },
    ]);
  });

  it("eksik ve fazla aynı günde: eksik az, fazla çok", () => {
    expect(menuWarnings(rules, items(MON, { [SOUP]: 1, [MAIN]: 4, [DESSERT]: 2 }), [MON])).toEqual([
      { day: MON, category_id: SOUP, kind: "missing", count: 1, expected: 2 },
      { day: MON, category_id: MAIN, kind: "extra", count: 4, expected: 3 },
    ]);
  });

  it("pakette kuralı olmayan kategorideki yemek fazladır (beklenen 0) ve kural kategorilerinden sonra gelir", () => {
    const w = menuWarnings(
      rules,
      [...items(MON, { [SIDE]: 1 }), ...items(MON, { [SOUP]: 3, [MAIN]: 3, [DESSERT]: 2 })],
      [MON],
    );
    expect(w).toEqual([
      { day: MON, category_id: SOUP, kind: "extra", count: 3, expected: 2 },
      { day: MON, category_id: SIDE, kind: "extra", count: 1, expected: 0 },
    ]);
  });

  it("kuralı olmayan kategoriler ilk görüldükleri sırayla", () => {
    const w = menuWarnings(
      [{ category_id: MAIN, option_count: 1 }],
      [item(MON, DESSERT, "t1"), item(MON, MAIN, "m1"), item(MON, SIDE, "y1"), item(MON, DESSERT, "t2")],
      [MON],
    );
    expect(w.map((x) => [x.category_id, x.count])).toEqual([
      [DESSERT, 2],
      [SIDE, 1],
    ]);
  });

  it("aynı yemek aynı gün ve kategoride iki kez sayılmaz", () => {
    const one = [{ category_id: SOUP, option_count: 2 }];
    expect(menuWarnings(one, [item(MON, SOUP, "s1"), item(MON, SOUP, "s1")], [MON])).toEqual([
      { day: MON, category_id: SOUP, kind: "missing", count: 1, expected: 2 },
    ]);
    // Farklı günlerde aynı yemek ayrı sayılır
    expect(
      menuWarnings(
        one,
        [item(MON, SOUP, "s1"), item(MON, SOUP, "s2"), item(TUE, SOUP, "s1"), item(TUE, SOUP, "s2")],
        [MON, TUE],
      ),
    ).toEqual([]);
  });

  it("kural değişince hesap da değişir (aynı menü, yeni kural)", () => {
    const two = [item(MON, MAIN, "m1"), item(MON, MAIN, "m2")];
    const kinds = (n: number) =>
      menuWarnings([{ category_id: MAIN, option_count: n }], two, [MON]).map((w) => w.kind);
    expect(kinds(2)).toEqual([]);
    expect(kinds(3)).toEqual(["missing"]);
    expect(kinds(1)).toEqual(["extra"]);
  });

  it("gün sırasına, sonra kural sırasına göre sıralanır; verilmeyen (kapalı) günler sayılmaz", () => {
    const all = [...items(TUE, { [MAIN]: 1 }), ...items(MON, { [SOUP]: 2, [MAIN]: 3, [DESSERT]: 1 })];
    const w = menuWarnings(rules, all, [MON, TUE]);
    expect(w.map((x) => [x.day, x.category_id, x.kind])).toEqual([
      [MON, DESSERT, "missing"],
      [TUE, SOUP, "missing"],
      [TUE, MAIN, "missing"],
      [TUE, DESSERT, "missing"],
    ]);
    // Salı kapalıysa (açık günlerde yok) uyarı da yok
    expect(menuWarnings(rules, all, [MON]).map((x) => x.day)).toEqual([MON]);
  });

  it("paketin hiç kuralı yoksa (yapılandırılmamış) uyarı üretilmez; menü boşsa da", () => {
    expect(menuWarnings([], items(MON, { [SOUP]: 1 }), [MON])).toEqual([]);
    expect(menuWarnings([], [], [MON])).toEqual([]);
    expect(menuWarnings(rules, [], [])).toEqual([]);
  });

  it("girdiyi değiştirmez", () => {
    const r = Object.freeze([Object.freeze({ category_id: SOUP, option_count: 1 })]);
    const i = Object.freeze([Object.freeze(item(MON, SOUP, "s1"))]);
    const d = Object.freeze([MON]);
    expect(() => menuWarnings(r, i, d)).not.toThrow();
    expect(menuWarnings(r, i, d)).toEqual([]);
  });
});
