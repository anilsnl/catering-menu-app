import { describe, expect, it } from "vitest";
import {
  defaultWeek,
  addDays,
  hiddenDays,
  isMonday,
  isoDow,
  isoWeek,
  isServiceDay,
  mondayOf,
  todayIn,
  weekColumns,
  weekDays,
} from "./week.ts";

const WORKDAYS = [1, 2, 3, 4, 5];

describe("tarih yardımcıları", () => {
  it("gün ekler (ay ve yıl geçişi)", () => {
    expect(addDays("2026-12-07", 4)).toBe("2026-12-11");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2026-12-07", -7)).toBe("2026-11-30");
  });

  it("ISO haftanın günü ve pazartesi", () => {
    expect(isoDow("2026-12-07")).toBe(1);
    expect(isoDow("2026-12-13")).toBe(7);
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(isMonday("2026-12-07")).toBe(true);
    expect(isMonday("2026-12-08")).toBe(false);
    expect(isMonday("2026-02-30")).toBe(false);
    expect(isMonday("yanlis")).toBe(false);
  });

  it("ISO hafta numarası", () => {
    expect(isoWeek("2026-12-07")).toBe(50);
    expect(isoWeek("2026-01-01")).toBe(1);
    expect(isoWeek("2027-01-01")).toBe(53);
  });

  it("bugün tenant saat diliminde", () => {
    // 3 Aralık 22:30 UTC = 4 Aralık 01:30 İstanbul
    expect(todayIn("Europe/Istanbul", new Date("2026-12-03T22:30:00Z"))).toBe("2026-12-04");
    expect(todayIn("UTC", new Date("2026-12-03T22:30:00Z"))).toBe("2026-12-03");
  });

  it("haftanın yedi günü", () => {
    expect(weekDays("2026-12-07")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });
});

describe("varsayılan hafta (#79)", () => {
  it("adres verilmezse içinde bulunulan hafta (pazar dahil)", () => {
    expect(defaultWeek("", "2026-12-05")).toBe("2026-11-30"); // Cumartesi
    expect(defaultWeek("", "2026-12-06")).toBe("2026-11-30"); // Pazar
    expect(defaultWeek("", "2026-12-07")).toBe("2026-12-07"); // Pazartesi
  });

  it("adresteki pazartesi önceliklidir; geçersiz değer yok sayılır", () => {
    expect(defaultWeek("2026-12-14", "2026-12-05")).toBe("2026-12-14");
    expect(defaultWeek("2026-12-15", "2026-12-05")).toBe("2026-11-30");
    expect(defaultWeek("abc", "2026-12-05")).toBe("2026-11-30");
  });
});

describe("servis günleri ve kolonlar", () => {
  it("istisna yoksa varsayılan iş günleri (is_service_day ile aynı kural)", () => {
    expect(isServiceDay("2026-12-07", {}, WORKDAYS)).toBe(true);
    expect(isServiceDay("2026-12-12", {}, WORKDAYS)).toBe(false);
    expect(isServiceDay("2026-12-12", { "2026-12-12": true }, WORKDAYS)).toBe(true);
    expect(isServiceDay("2026-12-08", { "2026-12-08": false }, WORKDAYS)).toBe(false);
  });

  it("varsayılan: Pzt–Cum kolon, hafta sonu gizli", () => {
    const cols = weekColumns("2026-12-07", {}, WORKDAYS);
    expect(cols.map((c) => c.day)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(cols.every((c) => c.open)).toBe(true);
    expect(hiddenDays("2026-12-07", {}, WORKDAYS)).toEqual(["2026-12-12", "2026-12-13"]);
  });

  it("açılan Cumartesi ekstra kolon, kapatılan gün kolon olarak kalır ama kapalı", () => {
    const cols = weekColumns("2026-12-07", { "2026-12-12": true, "2026-12-08": false }, WORKDAYS);
    expect(cols.map((c) => [c.day, c.open])).toEqual([
      ["2026-12-07", true],
      ["2026-12-08", false],
      ["2026-12-09", true],
      ["2026-12-10", true],
      ["2026-12-11", true],
      ["2026-12-12", true],
    ]);
    expect(hiddenDays("2026-12-07", { "2026-12-12": true }, WORKDAYS)).toEqual(["2026-12-13"]);
  });
});
