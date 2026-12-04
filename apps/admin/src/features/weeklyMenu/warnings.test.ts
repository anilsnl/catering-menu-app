import { describe, expect, it } from "vitest";
import { menuWarnings } from "./warnings.ts";

const SOUP = 1;
const MAIN = 2;
const DESSERT = 4;
const SIDE = 3;
const rules = [
  { category_id: SOUP, option_count: 2 },
  { category_id: MAIN, option_count: 3 },
  { category_id: DESSERT, option_count: 2 },
];
const MON = "2026-12-07";
const TUE = "2026-12-08";
const FRI = "2026-12-11";

const items = (day: string, counts: Record<number, number>) =>
  Object.entries(counts).flatMap(([cat, n]) =>
    Array.from({ length: n }, () => ({ day, category_id: Number(cat) })),
  );

describe("paket kuralına göre uyarılar", () => {
  it("kural karşılanıyorsa uyarı yok", () => {
    expect(menuWarnings(rules, items(MON, { [SOUP]: 2, [MAIN]: 3, [DESSERT]: 2 }), [MON])).toEqual([]);
  });

  it("eksik kategori gün ve kategoriyle döner", () => {
    expect(menuWarnings(rules, items(FRI, { [SOUP]: 2, [MAIN]: 3 }), [FRI])).toEqual([
      { day: FRI, category_id: DESSERT, kind: "missing", count: 0, expected: 2 },
    ]);
  });

  it("fazla seçenek ve kuralda olmayan kategori fazla sayılır", () => {
    expect(menuWarnings(rules, items(MON, { [SOUP]: 3, [MAIN]: 3, [DESSERT]: 2, [SIDE]: 1 }), [MON])).toEqual(
      [
        { day: MON, category_id: SOUP, kind: "extra", count: 3, expected: 2 },
        { day: MON, category_id: SIDE, kind: "extra", count: 1, expected: 0 },
      ],
    );
  });

  it("gün sırasına, sonra kural sırasına göre sıralanır; kapalı günler sayılmaz", () => {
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

  it("paketin kuralı yoksa uyarı üretilmez", () => {
    expect(menuWarnings([], items(MON, { [SOUP]: 1 }), [MON])).toEqual([]);
  });
});
