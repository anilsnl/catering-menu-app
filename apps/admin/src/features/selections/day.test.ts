import { describe, expect, it } from "vitest";
import { addDays, isIsoDate, relativeDay, todayIn } from "./day.ts";

describe("gün yardımcıları", () => {
  it("ay ve yıl sınırında gün ekler", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("adresten gelen değeri doğrular", () => {
    expect(isIsoDate("2026-12-09")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("09.12.2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });

  it("bugün tenant saat dilimindedir (UTC gece yarısından önce İstanbul'da ertesi gün)", () => {
    const at = new Date("2026-12-08T22:30:00Z"); // İstanbul 01:30, 9 Aralık
    expect(todayIn("Europe/Istanbul", at)).toBe("2026-12-09");
    expect(todayIn("UTC", at)).toBe("2026-12-08");
  });

  it("dün, bugün, yarın; ötesi göreli değil", () => {
    expect(relativeDay("2026-12-08", "2026-12-09")).toBe("yesterday");
    expect(relativeDay("2026-12-09", "2026-12-09")).toBe("today");
    expect(relativeDay("2026-12-10", "2026-12-09")).toBe("tomorrow");
    expect(relativeDay("2026-12-12", "2026-12-09")).toBeNull();
  });
});
