import { describe, expect, it } from "vitest";
import { readFirstSheet, toSafeFileName, writeWorkbook, XLSX_MIME } from "./index.ts";

describe("Excel yazma ve okuma", () => {
  it("Türkçe karakterleri, sayıları ve boş hücreleri bozmadan geri okur", async () => {
    const blob = await writeWorkbook([
      {
        name: "Çalışanlar",
        columns: [{ header: "Ad" }, { header: "Soyad" }, { header: "Son 4 hane" }, { header: "Porsiyon" }],
        rows: [
          ["Ayşe", "Çağlayan", "0873", 3],
          ["İsmail", "Öztürk-Şahin", "1111", null],
        ],
      },
    ]);
    expect(blob.type).toBe(XLSX_MIME);
    expect(await readFirstSheet(blob)).toEqual([
      ["Ad", "Soyad", "Son 4 hane", "Porsiyon"],
      ["Ayşe", "Çağlayan", "0873", 3],
      ["İsmail", "Öztürk-Şahin", "1111", null],
    ]);
  });

  it("formül gibi başlayan metin formül olarak değil, düz metin olarak yazılır", async () => {
    const blob = await writeWorkbook([
      { name: "S", columns: [{ header: "Not" }], rows: [['=HYPERLINK("http://x","tıkla")'], ["+90 532"]] },
    ]);
    const rows = await readFirstSheet(blob);
    expect(rows[1]).toEqual(['=HYPERLINK("http://x","tıkla")']);
    expect(rows[2]).toEqual(["+90 532"]);
  });

  it("sayfa adı Excel sınırlarına uyar (31 karakter, yasak karakter yok)", async () => {
    const blob = await writeWorkbook([
      { name: "Aksoy Lojistik / Kasım 2026: Mutabakat raporu [detay]", columns: [{ header: "A" }], rows: [] },
    ]);
    expect(await readFirstSheet(blob)).toEqual([["A"]]);
  });
});

describe("dosya adı", () => {
  it("Türkçe karakteri korur, işletim sistemlerinde yasak karakterleri atar", () => {
    expect(toSafeFileName('Aksoy/Lojistik: "Kasım" 2026?')).toBe("Aksoy-Lojistik- Kasım 2026");
    expect(toSafeFileName("  ")).toBe("dosya");
  });
});
