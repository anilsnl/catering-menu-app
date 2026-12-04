import { describe, expect, it } from "vitest";
import type { I18nText } from "@cma/i18n";
import { buildMatrix, buildPacking, estimateKitchenPages } from "./kitchen.ts";
import type { Category, PrintFirm, PrintPortion, PrintSelection } from "./types.ts";

const cats: Category[] = [
  { id: 2, key: "main", name_i18n: { tr: "Ana yemek" }, sort: 2 },
  { id: 1, key: "soup", name_i18n: { tr: "Çorba" }, sort: 1 },
  { id: 4, key: "dessert", name_i18n: { tr: "Tatlı / meyve" }, sort: 4 },
];
const text = (v: I18nText) => v?.tr ?? "";
const firm = (id: string, name: string, order: number, boxes: number, closed = true): PrintFirm => ({
  delivery_order: order,
  firm_id: id,
  name,
  slug: id,
  delivery_time: `1${order}:00:00`,
  deadline: "2026-12-09T08:00:00Z",
  is_closed: closed,
  boxes,
  active_employees: boxes + 1,
});
const portion = (
  cat: number,
  dish: string,
  tr: string,
  firmId: string,
  n: number,
  allergens: string[] = [],
) =>
  ({
    category_id: cat,
    category_key: cat === 1 ? "soup" : "main",
    category_sort: cat,
    dish_id: dish,
    dish_name_i18n: { tr },
    allergens,
    firm_id: firmId,
    portions: n,
  }) satisfies PrintPortion;

describe("mutfak dökümü: yemek × firma", () => {
  const firms = [firm("f2", "Kuzey Mimarlık", 1, 3), firm("f1", "Aksoy Lojistik", 2, 5)].map((f) => ({
    id: f.firm_id,
    name: f.name,
    boxes: f.boxes,
  }));
  const rows = [
    portion(1, "d1", "Tarhana", "f1", 3, ["gluten", "milk"]),
    portion(1, "d1", "Tarhana", "f2", 1, ["gluten", "milk"]),
    portion(1, "d2", "Sebze çorbası", "f2", 2, ["celery"]),
    portion(2, "d3", "Nohut", "f1", 5),
    portion(2, "d4", "Hünkâr beğendi", "f2", 3, ["milk"]),
  ];

  it("hücreler firma (teslim) sırasında; eksik firma 0; ara toplamlar ve genel toplam kutu sayısı", () => {
    const m = buildMatrix(rows, firms, cats, text);
    expect(m.firms.map((f) => f.name)).toEqual(["Kuzey Mimarlık", "Aksoy Lojistik"]);
    expect(m.total).toBe(8);
    expect(m.categories.map((c) => c.name)).toEqual(["Çorba", "Ana yemek"]);
    const soup = m.categories[0]!;
    expect(soup.rows.map((r) => [r.name, r.total, r.cells])).toEqual([
      ["Tarhana", 4, [1, 3]],
      ["Sebze çorbası", 2, [2, 0]],
    ]);
    expect(soup.rows[0]!.allergens).toEqual(["gluten", "milk"]);
    expect([soup.total, soup.cells]).toEqual([6, [3, 3]]);
    expect(m.categories[1]!.rows.map((r) => r.name)).toEqual(["Nohut", "Hünkâr beğendi"]);
  });

  it("kutusu olmayan firma sütun olmaz", () => {
    const m = buildMatrix(rows, [...firms, { id: "f9", name: "Boş Firma", boxes: 0 }], cats, text);
    expect(m.firms.map((f) => f.id)).toEqual(["f2", "f1"]);
    expect(m.categories[0]!.cells).toHaveLength(2);
  });

  it("kapsam dışı firmanın satırı matrise girmez", () => {
    const m = buildMatrix(rows, [firms[0]!], cats, text);
    expect(m.categories[0]!.rows.map((r) => [r.name, r.total])).toEqual([
      ["Sebze çorbası", 2],
      ["Tarhana", 1],
    ]);
    expect(m.categories[1]!.rows.map((r) => r.name)).toEqual(["Hünkâr beğendi"]);
  });
});

describe("paketleme listesi", () => {
  const sel = (
    firmId: string,
    order: number,
    seq: number,
    total: number,
    last: string,
    first: string,
    picks: Record<string, string>,
  ): PrintSelection => ({
    delivery_order: order,
    firm_id: firmId,
    firm_name: firmId === "f1" ? "Aksoy Lojistik" : "Kuzey Mimarlık",
    firm_seq: seq,
    firm_total: total,
    employee_id: `${firmId}-${seq}`,
    last_name: last,
    first_name: first,
    picks: Object.fromEntries(
      Object.entries(picks).map(([k, tr]) => [k, { dish_id: tr, name_i18n: { tr } }]),
    ),
  });
  const firms = [firm("f2", "Kuzey Mimarlık", 1, 1), firm("f1", "Aksoy Lojistik", 2, 2, false)];
  const rows = [
    sel("f2", 1, 1, 1, "Şahin", "Burak", { soup: "Tarhana", main: "Nohut" }),
    sel("f1", 2, 1, 2, "Can", "Cem", { main: "Nohut" }),
    sel("f1", 2, 2, 2, "Çelik", "Elif", { soup: "Tarhana", main: "Nohut", dessert: "Kazandibi" }),
  ];

  it("firma başına grup, teslim sırasıyla; seçimler kategori sütunlarına, seçilmeyen null", () => {
    const g = buildPacking(rows, firms, cats, text);
    expect(g.map((x) => [x.firm.name, x.rows.length, x.firm.closed])).toEqual([
      ["Kuzey Mimarlık", 1, true],
      ["Aksoy Lojistik", 2, false],
    ]);
    expect(g[1]!.rows[0]).toMatchObject({ seq: 1, total: 2, lastName: "Can", picks: [null, "Nohut", null] });
    expect(g[1]!.rows[1]!.picks).toEqual(["Tarhana", "Nohut", "Kazandibi"]);
  });

  it("firmanın yemek dağılımı (paket karışımı) kategori sırasıyla, çoktan aza", () => {
    const g = buildPacking(rows, firms, cats, text);
    expect(g[1]!.mix).toEqual([
      [{ name: "Tarhana", count: 1 }],
      [{ name: "Nohut", count: 2 }],
      [{ name: "Kazandibi", count: 1 }],
    ]);
  });
});

describe("döküm sayfa tahmini", () => {
  it("21 kişi tek firma: özet + 1 sayfa paketleme", () => {
    expect(estimateKitchenPages([21], { summary: true, packing: true })).toBe(2);
    expect(estimateKitchenPages([21], { summary: false, packing: true })).toBe(1);
    expect(estimateKitchenPages([21], { summary: true, packing: false })).toBe(1);
  });

  it("uzun firma sonraki sayfalara taşar; boş kapsamda sayfa yok", () => {
    expect(estimateKitchenPages([120], { summary: true, packing: true })).toBe(4);
    expect(estimateKitchenPages([], { summary: true, packing: true })).toBe(0);
    expect(estimateKitchenPages([0, 0], { summary: true, packing: true })).toBe(0);
  });
});
