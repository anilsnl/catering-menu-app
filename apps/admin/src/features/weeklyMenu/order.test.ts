import { describe, expect, it } from "vitest";
import { groupOf, moveTargets, moveToDay, moveWithin } from "./order.ts";

const MON = "2026-12-07";
const TUE = "2026-12-08";
const WED = "2026-12-09";
const it_ = (id: string, day: string, category_id: number, sort: number, dish_id = `d-${id}`) => ({
  id,
  day,
  category_id,
  sort,
  dish_id,
});

const items = [
  it_("a", MON, 1, 0),
  it_("b", MON, 1, 0), // eşit sort: kopyalanmış haftalarda olabilir, id'ye göre sıralanır
  it_("c", MON, 1, 5),
  it_("x", MON, 2, 0),
  it_("t", TUE, 1, 3, "d-a"), // Salı'da "a" ile aynı yemek
];

describe("gün içi sıralama", () => {
  it("grup sort, sonra id sırasıyla", () => {
    expect(groupOf(items, MON, 1).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("aşağı/yukarı taşıma grubu 0..n-1 olarak yeniden numaralar, yalnızca değişenleri döner", () => {
    // b zaten 0'da: değişmediği için dönmez
    expect(moveWithin(items, "a", 1)).toEqual([
      { id: "a", sort: 1 },
      { id: "c", sort: 2 },
    ]);
    expect(moveWithin(items, "c", -1)).toEqual([
      { id: "c", sort: 1 },
      { id: "b", sort: 2 },
    ]);
  });

  it("kenardaysa taşıma yok", () => {
    expect(moveWithin(items, "a", -1)).toBeNull();
    expect(moveWithin(items, "c", 1)).toBeNull();
    expect(moveWithin(items, "x", 1)).toBeNull();
  });
});

describe("başka güne taşıma", () => {
  it("hedef grubun sonuna eklenir", () => {
    expect(moveToDay(items, "b", TUE)).toEqual({ id: "b", day: TUE, sort: 4 });
    expect(moveToDay(items, "x", WED)).toEqual({ id: "x", day: WED, sort: 0 });
  });

  it("aynı yemek hedef günde varsa taşınamaz; aynı güne taşıma yok", () => {
    expect(moveToDay(items, "a", TUE)).toBeNull();
    expect(moveToDay(items, "a", MON)).toBeNull();
  });

  it("uygun hedef günler", () => {
    expect(moveTargets(items, "a", [MON, TUE, WED])).toEqual([WED]);
    expect(moveTargets(items, "b", [MON, TUE, WED])).toEqual([TUE, WED]);
  });
});
