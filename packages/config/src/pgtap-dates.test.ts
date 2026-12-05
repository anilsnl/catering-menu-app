import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * #153: pgTAP fixtures must not use fixed dates that will become past within the project's lifetime. The
 * past-day lock (#100) and cutoff rules reject such dates once they pass, which turns the blocking pgTAP job
 * red for every PR. Use dates derived from `now() at time zone 'Europe/Istanbul'`, a date in the past, or a
 * far-future date (2090 or later) with the calendar the test needs.
 */
const testsDir = fileURLToPath(new URL("../../../supabase/tests/database/", import.meta.url));
const FAR_FUTURE = 2090;
const DATE = /\b(20\d\d)-(0[1-9]|1[0-2])-([0-2]\d|3[01])\b/g;

export function nearFutureDates(sql: string, today: Date): string[] {
  const todayIso = today.toISOString().slice(0, 10);
  return [...sql.matchAll(DATE)]
    .map((m) => m[0])
    .filter((d) => d >= todayIso && Number(d.slice(0, 4)) < FAR_FUTURE);
}

describe("pgTAP fixture dates", () => {
  it("finds near-future dates and ignores past and far-future ones", () => {
    const sql = "values ('2020-01-06'), ('2027-05-03'), ('2094-05-03'), ('2026-12-31 10:30+03')";
    expect(nearFutureDates(sql, new Date("2026-12-05T00:00:00Z"))).toEqual(["2027-05-03", "2026-12-31"]);
  });

  for (const file of readdirSync(testsDir).filter((f) => f.endsWith(".test.sql"))) {
    it(`${file} has no fixed date that will become past before ${FAR_FUTURE}`, () => {
      expect(nearFutureDates(readFileSync(join(testsDir, file), "utf8"), new Date())).toEqual([]);
    });
  }
});
