import type { EmployeeWeekResult } from "@cma/supabase";
import { describe, expect, it } from "vitest";
import {
  applySelection,
  dayDate,
  defaultDay,
  pickedCount,
  remaining,
  tenantToday,
  visibleDays,
} from "./week.ts";

type Week = Extract<EmployeeWeekResult, { ok: true }>;
const dish = (id: string) => ({
  id,
  name_i18n: { tr: id },
  description_i18n: {},
  image_path: null,
  tags: [],
  allergens: [],
});
const day = (
  d: string,
  is_open: boolean,
  deadline: string,
  selections: { category_id: number; dish_id: string }[] = [],
) => ({
  day: d,
  is_open,
  deadline,
  items: [
    { category_id: 1, dish: dish(`${d}-a`) },
    { category_id: 2, dish: dish(`${d}-b`) },
  ],
  selections,
  removed_selections: [],
});
const week: Week = {
  ok: true,
  week_start: "2026-12-07",
  categories: [
    { id: 1, key: "soup", name_i18n: { tr: "Çorba" }, option_count: 1, pick_count: 1 },
    { id: 2, key: "main", name_i18n: { tr: "Ana" }, option_count: 1, pick_count: 1 },
  ],
  days: [
    day("2026-12-07", true, "2026-12-07T07:30:00Z", [{ category_id: 1, dish_id: "2026-12-07-a" }]),
    day("2026-12-08", false, "2026-12-08T07:30:00Z"),
    day("2026-12-09", true, "2026-12-09T07:30:00Z"),
    day("2026-12-10", true, "2026-12-10T07:30:00Z"),
  ],
};

describe("hafta", () => {
  it("tenant saat dilimine göre bugün (UTC gece yarısı farkı)", () => {
    expect(tenantToday(new Date("2026-12-08T22:30:00Z"), "Europe/Istanbul")).toBe("2026-12-09");
    expect(tenantToday(new Date("2026-12-08T20:30:00Z"), "Europe/Istanbul")).toBe("2026-12-08");
  });

  it("gün tarihi takvim günü olarak biçimlenir (saat dilimi kaymaz)", () => {
    expect(dayDate("2026-12-09").toISOString()).toBe("2026-12-09T12:00:00.000Z");
  });

  it("yalnızca açık servis günleri gösterilir", () => {
    expect(visibleDays(week).map((d) => d.day)).toEqual(["2026-12-07", "2026-12-09", "2026-12-10"]);
  });

  it("varsayılan gün: bugün açıksa bugün, değilse seçimi açık ilk gün, o da yoksa son gün", () => {
    const at = (iso: string) => new Date(iso);
    expect(defaultDay(week, "2026-12-09", at("2026-12-09T06:00:00Z"))).toBe("2026-12-09");
    // Salı kapalı: seçimi açık ilk gün Çarşamba
    expect(defaultDay(week, "2026-12-08", at("2026-12-08T06:00:00Z"))).toBe("2026-12-09");
    // Çarşamba kapanış geçti: bugün yine gösterilir (seçimini görsün)
    expect(defaultDay(week, "2026-12-09", at("2026-12-09T09:00:00Z"))).toBe("2026-12-09");
    // Hafta bitti
    expect(defaultDay(week, "2026-12-13", at("2026-12-13T09:00:00Z"))).toBe("2026-12-10");
  });

  it("seçim sayısı ve seçimin uygulanması (değiştir, kaldır)", () => {
    const d = week.days[0]!;
    expect(pickedCount(d, week.categories)).toBe(1);
    const w2 = applySelection(week, "2026-12-07", 2, "2026-12-07-b");
    expect(pickedCount(w2.days[0]!, week.categories)).toBe(2);
    const w3 = applySelection(w2, "2026-12-07", 1, null);
    expect(w3.days[0]!.selections).toEqual([{ category_id: 2, dish_id: "2026-12-07-b" }]);
    expect(week.days[0]!.selections).toHaveLength(1); // değişmez
  });

  it("kapanışa kalan süre saat ve dakika", () => {
    expect(remaining("2026-12-09T07:30:00Z", new Date("2026-12-09T06:18:00Z"))).toEqual({
      hours: 1,
      minutes: 12,
      passed: false,
    });
    expect(remaining("2026-12-09T07:30:00Z", new Date("2026-12-09T07:30:00Z"))).toEqual({
      hours: 0,
      minutes: 0,
      passed: true,
    });
    expect(remaining("2026-12-09T07:30:00Z", new Date("2026-12-09T07:29:30Z"))).toEqual({
      hours: 0,
      minutes: 1,
      passed: false,
    });
  });
});
