import { describe, expect, it } from "vitest";
import {
  addMonths,
  applyToggle,
  calendarCells,
  firstOfMonth,
  isoDow,
  monthOf,
  parseMonth,
  saveErrorKey,
  toggleChange,
  type CalendarDay,
} from "./calendar.ts";

const WORKDAYS = [1, 2, 3, 4, 5];

/** Aralık 2026: 1'i Salı. 19 Cumartesi açık (Telafi), 24 Perşembe kapalı (Arife). */
const DEC: CalendarDay[] = Array.from({ length: 31 }, (_, i) => {
  const day = `2026-12-${String(i + 1).padStart(2, "0")}`;
  const dow = isoDow(day);
  if (i + 1 === 19) return { day, is_open: true, source: "override", note: "Telafi" };
  if (i + 1 === 24) return { day, is_open: false, source: "override", note: "Arife" };
  // Haftalık menü ekranından kalan, varsayılanla aynı satır (gün sabitlenmiş)
  if (i + 1 === 7) return { day, is_open: true, source: "override", note: null };
  return { day, is_open: dow <= 5, source: "default", note: null };
});

describe("ay yardımcıları", () => {
  it("adresteki ay değerini doğrular", () => {
    expect(parseMonth("2026-12")).toBe("2026-12");
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth("2026-1")).toBeNull();
    expect(parseMonth("aralık")).toBeNull();
    expect(parseMonth(null)).toBeNull();
  });

  it("ay ileri-geri gider, yıl sınırını geçer", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-05", -13)).toBe("2025-04");
  });

  it("ayın ilk günü ve bir günün ayı", () => {
    expect(firstOfMonth("2026-12")).toBe("2026-12-01");
    expect(monthOf("2026-12-19")).toBe("2026-12");
  });

  it("ISO haftanın günü: 1 Pazartesi … 7 Pazar", () => {
    expect(isoDow("2026-12-07")).toBe(1);
    expect(isoDow("2026-12-01")).toBe(2);
    expect(isoDow("2026-12-20")).toBe(7);
  });
});

describe("takvim hücreleri", () => {
  const cal = calendarCells(DEC, WORKDAYS, "2026-12-04");

  it("ay pazartesiden başlayan ızgaraya yerleşir: 1 Aralık Salı → bir boş hücre", () => {
    expect(cal.leading).toBe(1);
    expect(cal.cells).toHaveLength(31);
  });

  it("varsayılandan farklı günler işaretlenir; aynı olan istisna satırı işaretlenmez", () => {
    const by = (d: number) => cal.cells[d - 1]!;
    expect(by(19)).toMatchObject({ open: true, defaultOpen: false, differs: true, note: "Telafi" });
    expect(by(24)).toMatchObject({ open: false, defaultOpen: true, differs: true, note: "Arife" });
    expect(by(7)).toMatchObject({ open: true, defaultOpen: true, differs: false });
    expect(by(20)).toMatchObject({ open: false, defaultOpen: false, differs: false });
  });

  it("bugünden önceki günler geçmiş, bugün işaretli", () => {
    expect(cal.cells.filter((c) => c.past).map((c) => c.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(cal.cells.find((c) => c.today)?.day).toBe("2026-12-04");
  });

  it("istisnalar: yalnızca gün bazında kaydı olan günler, tarih sırasıyla", () => {
    expect(cal.overrides.map((c) => c.day)).toEqual(["2026-12-07", "2026-12-19", "2026-12-24"]);
  });

  it("varsayılan iş günleri değişince vurgu yeniden hesaplanır", () => {
    const sat = calendarCells(DEC, [1, 2, 3, 4, 5, 6], "2026-12-04");
    expect(sat.cells[18]).toMatchObject({ defaultOpen: true, differs: false });
  });
});

describe("güne dokununca", () => {
  it("varsayılan günü değiştirmek istisna yazar", () => {
    expect(toggleChange(DEC[13]!, WORKDAYS)).toEqual({ kind: "upsert", is_open: false }); // 14 Pzt
    expect(toggleChange(DEC[19]!, WORKDAYS)).toEqual({ kind: "upsert", is_open: true }); // 20 Paz
  });

  it("istisnayı varsayılana döndürmek satırı siler", () => {
    expect(toggleChange(DEC[18]!, WORKDAYS)).toEqual({ kind: "delete" }); // 19 Cmt açık → kapalı
    expect(toggleChange(DEC[23]!, WORKDAYS)).toEqual({ kind: "delete" }); // 24 Per kapalı → açık
  });

  it("varsayılanla aynı istisna satırı kapatılınca istisna kalır", () => {
    expect(toggleChange(DEC[6]!, WORKDAYS)).toEqual({ kind: "upsert", is_open: false });
  });

  it("iyimser güncelleme: silmede not ve kaynak da sıfırlanır", () => {
    const after = applyToggle(DEC, "2026-12-19", { kind: "delete" }, WORKDAYS);
    expect(after[18]).toEqual({ day: "2026-12-19", is_open: false, source: "default", note: null });
    const closed = applyToggle(DEC, "2026-12-14", { kind: "upsert", is_open: false }, WORKDAYS);
    expect(closed[13]).toEqual({ day: "2026-12-14", is_open: false, source: "override", note: null });
    // Diğer günler aynı nesne kalır
    expect(closed[12]).toBe(DEC[12]);
  });
});

describe("kaydetme hatası", () => {
  it("geçmiş gün (sunucu kilidi, #100) ayrı mesaj", () => {
    expect(saveErrorKey({ hint: "past_day", code: "P0001", message: "x" })).toBe(
      "admin.settings.calendar.pastError",
    );
  });

  it("a day whose first cutoff has passed (server lock, #151) has its own message", () => {
    expect(saveErrorKey({ hint: "day_locked", code: "P0001", message: "x" })).toBe(
      "admin.settings.calendar.lockedError",
    );
  });

  it("diğer hatalar genel mesaj", () => {
    expect(saveErrorKey({ hint: "menu_locked", code: "P0001" })).toBe("admin.settings.calendar.saveError");
    expect(saveErrorKey(new Error("ağ"))).toBe("admin.settings.calendar.saveError");
    expect(saveErrorKey(null)).toBe("admin.settings.calendar.saveError");
  });
});
