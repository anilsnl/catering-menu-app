import { describe, expect, it } from "vitest";
import { offeredCategoryCount, totalOptions } from "./rules.ts";

const SOUP = 1;
const MAIN = 2;
const SIDE = 3;
const DESSERT = 4;

const rules = [
  { category_id: SOUP, option_count: 2 },
  { category_id: MAIN, option_count: 3 },
  { category_id: SIDE, option_count: 2 },
];

describe("kart özeti", () => {
  it("günlük toplam seçenek ve sunulan kategori sayısı", () => {
    expect(totalOptions(rules)).toBe(7);
    expect(offeredCategoryCount(rules)).toBe(3);
    expect(offeredCategoryCount([...rules, { category_id: DESSERT, option_count: 0 }])).toBe(3);
  });
});
