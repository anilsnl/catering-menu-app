import { readFirstSheet, writeWorkbook } from "@cma/excel";
import { describe, expect, it } from "vitest";
import {
  addMonths,
  monthOf,
  parseMonth,
  sheetSpec,
  summarize,
  visibleRows,
  type ReconRow,
  type SheetLabels,
} from "./report.ts";

const row = (day: string, selected: number, closed: boolean, active = 10): ReconRow => ({
  day,
  selected_employees: selected,
  is_closed: closed,
  active_employees: active,
  not_selected: Math.max(active - selected, 0),
  deadline: `${day}T07:30:00+00:00`,
});

/** RPC sırası (artan); 3 Aralık bugün ve henüz açık, 4 Aralık'ta önceden seçim var. */
const RPC: ReconRow[] = [
  row("2026-12-01", 8, true),
  row("2026-12-02", 6, true),
  row("2026-12-03", 4, false),
  row("2026-12-04", 3, false),
  row("2026-12-07", 0, false),
];

describe("görünen satırlar", () => {
  it("bugün ve öncesi; ileri günler (önceden seçim olsa da) gösterilmez", () => {
    expect(visibleRows(RPC, "2026-12-03").map((r) => r.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
  });

  it("geçmiş ay: hepsi", () => {
    expect(visibleRows(RPC, "2027-01-10")).toHaveLength(5);
  });

  it("sıra RPC'den bağımsız olarak tarihe göre", () => {
    expect(visibleRows([...RPC].reverse(), "2026-12-03").map((r) => r.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
  });
});

describe("özet", () => {
  it("toplam yalnızca kapanmış günlerden; ortalama ve katılım", () => {
    expect(summarize(visibleRows(RPC, "2026-12-03"))).toEqual({
      closedDays: 2,
      total: 14,
      notSelected: 6,
      average: 7,
      participation: 70,
      active: 10,
      openDay: RPC[2],
    });
  });

  it("hiç kapanmış gün yoksa sıfır, katılım yok", () => {
    expect(summarize([row("2026-12-01", 3, false)])).toMatchObject({
      closedDays: 0,
      total: 0,
      average: 0,
      participation: null,
    });
    expect(summarize([])).toMatchObject({ total: 0, active: 0, openDay: null });
  });

  it("katılım %100'ü geçmez (aktif sayı bugünkü; geçmişte seçen daha çok olabilir)", () => {
    expect(summarize([row("2026-11-02", 12, true, 10)]).participation).toBe(100);
  });
});

describe("ay", () => {
  it("adres değeri doğrulanır; ay ileri-geri", () => {
    expect(parseMonth("2026-11")).toBe("2026-11");
    expect(parseMonth("2026-00")).toBeNull();
    expect(parseMonth("x")).toBeNull();
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthOf("2026-12-03")).toBe("2026-12");
  });
});

describe("Excel", () => {
  const labels: SheetLabels = {
    sheet: "Aralık 2026",
    firm: "Firma",
    date: "Tarih",
    weekday: "Gün",
    selected: "Seçim yapan",
    notSelected: "Seçmeyen",
    delivered: "Teslim edilen porsiyon",
    status: "Durum",
    total: "Toplam (kapanan günler)",
    weekdayOf: (d) => `gün:${d}`,
    statusOf: (r) => (r.is_closed ? "Kapandı" : "Açık"),
    closedDays: (n) => `${n} gün`,
  };

  it("firma, tarih, günlük satırlar ve ekrandaki toplamla aynı toplam satırı", async () => {
    const rows = visibleRows(RPC, "2026-12-03");
    const summary = summarize(rows);
    const spec = sheetSpec("Aksoy Lojistik", rows, summary, labels);
    const read = await readFirstSheet(await writeWorkbook([spec]));
    expect(read[0]).toEqual([
      "Firma",
      "Tarih",
      "Gün",
      "Seçim yapan",
      "Seçmeyen",
      "Teslim edilen porsiyon",
      "Durum",
    ]);
    expect(read).toHaveLength(1 + 3 + 1);
    expect(read[1]).toEqual([
      "Aksoy Lojistik",
      new Date("2026-12-01T00:00:00Z"),
      "gün:2026-12-01",
      8,
      2,
      8,
      "Kapandı",
    ]);
    expect(read[3]?.[6]).toBe("Açık");
    expect(read[4]).toEqual(["Aksoy Lojistik", "Toplam (kapanan günler)", null, 14, 6, 14, "2 gün"]);
    expect(read[4]?.[5]).toBe(summary.total);
  });
});
