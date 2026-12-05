import { describe, expect, it } from "vitest";
import type { I18nText } from "@cma/i18n";
import { buildSummary } from "./summary.ts";
import type { Category, DishRow, FirmRow, ParticipationRow, PortionRow } from "./types.ts";

const cats: Category[] = [
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek" }, sort: 2 },
  { id: 1, key: "soup", name_i18n: { tr: "Çorba" }, sort: 1 },
  { id: 4, key: "dessert", name_i18n: { tr: "Tatlı" }, sort: 4 },
];
const dish = (id: string, category_id: number, tr: string): DishRow => ({
  id,
  category_id,
  name_i18n: { tr },
  image_path: null,
  allergens: [],
});
const dishes = [
  dish("d1", 1, "Tarhana"),
  dish("d2", 1, "Sebze çorbası"),
  dish("d3", 2, "Nohut"),
  dish("d4", 2, "Hünkâr beğendi"),
];
const portions: PortionRow[] = [
  { category_id: 1, dish_id: "d2", portions: 3 },
  { category_id: 1, dish_id: "d1", portions: 5 },
  { category_id: 2, dish_id: "d3", portions: 4 },
  { category_id: 2, dish_id: "d4", portions: 4 },
];
const firms: FirmRow[] = [
  { id: "f1", name: "Bereket Tekstil", delivery_time: "15:00:00" },
  { id: "f2", name: "Aksoy Lojistik", delivery_time: "12:00:00" },
  { id: "f3", name: "Çınar Hukuk", delivery_time: null },
];
const NOW = Date.parse("2026-12-09T08:30:00Z");
const participation: ParticipationRow[] = [
  { firm_id: "f1", selected_employees: 2, active_employees: 5, deadline: "2026-12-09T11:00:00Z" },
  { firm_id: "f2", selected_employees: 6, active_employees: 6, deadline: "2026-12-09T08:00:00Z" },
  { firm_id: "f3", selected_employees: 0, active_employees: 3, deadline: "2026-12-09T07:30:00Z" },
];
const text = (v: I18nText) => v?.tr ?? "";

const run = (over: Partial<Parameters<typeof buildSummary>[0]> = {}) =>
  buildSummary({
    portions,
    participation,
    firms,
    dishes,
    categories: cats,
    now: NOW,
    text,
    locale: "tr",
    ...over,
  });

describe("günlük özet", () => {
  it("teslim edilecek porsiyon seçen çalışan toplamı; seçmeyen = aktif − seçen", () => {
    const s = run();
    expect(s.delivered).toBe(8);
    expect(s.active).toBe(14);
    expect(s.notSelected).toBe(6);
  });

  it("yemekler kategori sırasıyla gruplanır, kategori içinde çoktan aza, eşitlikte ada göre", () => {
    const s = run();
    expect(s.categories.map((c) => c.name)).toEqual(["Çorba", "Ana yemek"]);
    expect(s.categories[0]!.items.map((i) => [i.name, i.portions])).toEqual([
      ["Tarhana", 5],
      ["Sebze çorbası", 3],
    ]);
    expect(s.categories[1]!.items.map((i) => i.name)).toEqual(["Hünkâr beğendi", "Nohut"]);
    expect(s.categories[1]!.total).toBe(8);
  });

  it("firmalar teslim saatine göre (saatsiz sona); her biri kendi kapanışında kesinleşir", () => {
    const s = run();
    expect(s.firms.map((f) => [f.name, f.closed])).toEqual([
      ["Aksoy Lojistik", true],
      ["Bereket Tekstil", false],
      ["Çınar Hukuk", true],
    ]);
    expect(s.closedCount).toBe(2);
    expect(s.final).toBe(false);
    expect(s.nextDeadline).toBe("2026-12-09T11:00:00Z");
  });

  it("tüm firmalar kapanınca liste kesinleşir", () => {
    const s = run({ now: Date.parse("2026-12-09T11:00:00Z") });
    expect(s.final).toBe(true);
    expect(s.nextDeadline).toBeNull();
  });

  it("firma yoksa kesinleşmiş sayılmaz", () => {
    expect(run({ participation: [], firms: [] }).final).toBe(false);
  });

  it("ad bulunamayan yemek boş kalmaz", () => {
    const s = run({ dishes: [] });
    expect(s.categories[0]!.items[0]!.name).toBe("—");
  });
});
