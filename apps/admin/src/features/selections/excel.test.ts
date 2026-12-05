import { readFirstSheet, writeWorkbook } from "@cma/excel";
import { describe, expect, it } from "vitest";
import { outputSheets, summarySheets } from "./excel.ts";
import type { Matrix, PackingGroup } from "./kitchen.ts";
import type { Summary } from "./summary.ts";

// Başlıklar sözlükten gelir; testte anahtarın son parçası
const t = (key: string) => key.split(".").pop()!;

const summary: Pick<Summary, "categories"> = {
  categories: [
    {
      id: 1,
      name: "Çorba",
      total: 7,
      items: [
        { dishId: "d1", name: "Ezogelin çorbası", imagePath: null, portions: 5 },
        { dishId: "d2", name: "Işkembe", imagePath: null, portions: 2 },
      ],
    },
    {
      id: 2,
      name: "Ana yemek",
      total: 3,
      items: [{ dishId: "d3", name: "Hünkâr beğendi", imagePath: null, portions: 3 }],
    },
  ],
};
const matrix: Matrix = {
  firms: [
    { id: "f1", name: "Şahin Gıda", boxes: 4 },
    { id: "f2", name: "Öztürk İnşaat", boxes: 3 },
  ],
  total: 7,
  categories: [
    {
      id: 1,
      key: "soup",
      name: "Çorba",
      total: 7,
      cells: [4, 3],
      rows: [
        { dishId: "d1", name: "Ezogelin çorbası", allergens: [], total: 5, cells: [3, 2] },
        { dishId: "d2", name: "Işkembe", allergens: [], total: 2, cells: [1, 1] },
      ],
    },
  ],
};
const packing: PackingGroup[] = [
  {
    firm: {
      id: "f1",
      name: "Şahin Gıda",
      deliveryTime: "12:00:00",
      deadline: "2026-12-09T08:00:00Z",
      closed: true,
      boxes: 1,
      active: 2,
    },
    rows: [{ seq: 1, total: 1, lastName: "Çağlayan", firstName: "Ayşe", picks: ["Işkembe", null] }],
    mix: [],
  },
];

describe("Excel: Özet", () => {
  it("mutfak listesi (kategori, yemek, adet) ve firma × yemek sayfası", () => {
    const [kitchen, byFirm] = summarySheets(summary, matrix, t);
    expect(kitchen!.name).toBe("kitchenSheet");
    expect(kitchen!.columns.map((c) => c.header)).toEqual(["category", "dish", "portions"]);
    expect(kitchen!.rows).toEqual([
      ["Çorba", "Ezogelin çorbası", 5],
      ["Çorba", "Işkembe", 2],
      ["Ana yemek", "Hünkâr beğendi", 3],
    ]);
    expect(byFirm!.columns.map((c) => c.header)).toEqual([
      "category",
      "dish",
      "total",
      "Şahin Gıda",
      "Öztürk İnşaat",
    ]);
    expect(byFirm!.rows).toEqual([
      ["Çorba", "Ezogelin çorbası", 5, 3, 2],
      ["Çorba", "Işkembe", 2, 1, 1],
      ["Çorba", "subtotal", 7, 4, 3],
    ]);
  });

  it("Türkçe karakterler dosyada bozulmaz (yaz → geri oku)", async () => {
    const blob = await writeWorkbook(summarySheets(summary, matrix, t));
    const rows = await readFirstSheet(blob);
    expect(rows).toEqual([
      ["category", "dish", "portions"],
      ["Çorba", "Ezogelin çorbası", 5],
      ["Çorba", "Işkembe", 2],
      ["Ana yemek", "Hünkâr beğendi", 3],
    ]);
  });
});

describe("Excel: Çıktılar", () => {
  it("üretim özeti ve paketleme listesi; seçilmeyen kategori boş hücre", () => {
    const sheets = outputSheets(matrix, packing, ["Çorba", "Ana yemek"], t, {
      summary: true,
      packing: true,
    });
    expect(sheets.map((s) => s.name)).toEqual(["summarySheet", "packingSheet"]);
    const pack = sheets[1]!;
    expect(pack.columns.map((c) => c.header)).toEqual([
      "firm",
      "seq",
      "lastName",
      "firstName",
      "Çorba",
      "Ana yemek",
    ]);
    expect(pack.rows).toEqual([["Şahin Gıda", 1, "Çağlayan", "Ayşe", "Işkembe", null]]);
  });

  it("kapatılan bölüm Excel'e de girmez", () => {
    const sheets = outputSheets(matrix, packing, ["Çorba"], t, { summary: false, packing: true });
    expect(sheets.map((s) => s.name)).toEqual(["packingSheet"]);
  });
});
