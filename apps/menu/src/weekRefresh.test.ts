import { describe, expect, it } from "vitest";
import { decideRefresh, STALE_AFTER_MS, VISIBLE_AFTER_MS, type RefreshInput } from "./weekRefresh.ts";

const TZ = "Europe/Istanbul";
// Tuesday 2026-11-24 12:00 in Istanbul (UTC+3)
const NOON = new Date("2026-11-24T09:00:00Z");
const loaded = { day: "2026-11-24", at: NOON.getTime() };

const input = (patch: Partial<RefreshInput>): RefreshInput => ({
  reason: "clock",
  loaded,
  now: NOON,
  timeZone: TZ,
  inFlight: false,
  pending: false,
  ...patch,
});

describe("decideRefresh", () => {
  it("does nothing on a clock tick while the tenant's day is the one the week was loaded for", () => {
    expect(decideRefresh(input({ now: new Date(NOON.getTime() + 11 * 3600_000) }))).toBe("skip");
  });

  it("fetches on a clock tick once the tenant's day changes (midnight in the tenant's time zone, not UTC)", () => {
    // 2026-11-24T21:00Z is 00:00 on the 25th in Istanbul, still the 24th in UTC
    expect(decideRefresh(input({ now: new Date("2026-11-24T20:59:00Z") }))).toBe("skip");
    expect(decideRefresh(input({ now: new Date("2026-11-24T21:00:00Z") }))).toBe("fetch");
  });

  it("fetches when today leaves the loaded week (Sunday night to Monday)", () => {
    const sunday = { day: "2026-11-29", at: new Date("2026-11-29T20:00:00Z").getTime() };
    expect(decideRefresh(input({ loaded: sunday, now: new Date("2026-11-29T21:01:00Z") }))).toBe("fetch");
  });

  it.each(["pageshow", "online", "app-updated", "select-failed"] as const)(
    "fetches on %s even when the data is fresh",
    (reason) => {
      expect(decideRefresh(input({ reason, now: new Date(NOON.getTime() + 1000) }))).toBe("fetch");
    },
  );

  it("fetches on visible unless the data is only seconds old (quick tab switches)", () => {
    const at = (ms: number) => new Date(NOON.getTime() + ms);
    expect(decideRefresh(input({ reason: "visible", now: at(VISIBLE_AFTER_MS - 1) }))).toBe("skip");
    expect(decideRefresh(input({ reason: "visible", now: at(VISIBLE_AFTER_MS) }))).toBe("fetch");
    expect(decideRefresh(input({ reason: "visible", now: new Date("2026-11-24T21:00:00Z") }))).toBe("fetch");
  });

  it("fetches on focus only when the data is older than the stale limit", () => {
    const at = (ms: number) => new Date(NOON.getTime() + ms);
    expect(decideRefresh(input({ reason: "focus", now: at(STALE_AFTER_MS - 1) }))).toBe("skip");
    expect(decideRefresh(input({ reason: "focus", now: at(STALE_AFTER_MS) }))).toBe("fetch");
  });

  it("fetches on focus when the day changed, however fresh the data", () => {
    expect(decideRefresh(input({ reason: "focus", now: new Date("2026-11-24T21:00:00Z") }))).toBe("fetch");
  });

  it("skips while a request is in flight: its answer is about to arrive (dedupe)", () => {
    expect(decideRefresh(input({ reason: "online", inFlight: true }))).toBe("skip");
  });

  it("defers while a selection is pending, so the answer cannot overwrite the optimistic choice", () => {
    expect(decideRefresh(input({ reason: "online", pending: true }))).toBe("defer");
    expect(decideRefresh(input({ reason: "clock", pending: true }))).toBe("skip");
  });

  it("without loaded data, fetches on any event but the clock (no polling while the week cannot load)", () => {
    expect(decideRefresh(input({ reason: "online", loaded: null }))).toBe("fetch");
    expect(decideRefresh(input({ reason: "focus", loaded: null }))).toBe("fetch");
    expect(decideRefresh(input({ reason: "clock", loaded: null }))).toBe("skip");
  });
});
