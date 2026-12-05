// When the open menu refetches its week (#167). Pure; the provider wires it to browser events and a clock.
// The menu stays open for days (a "remember me" tab, a restored tab, the installed app, which does not reload
// when it returns from the background), so the week must follow the tenant's calendar and the server's state.
import { tenantToday } from "./week.ts";

/** How often the open page checks whether the tenant's day changed. */
export const CLOCK_CHECK_MS = 30_000;

/** A week request still unanswered after this is given up, so it cannot block later refetches. */
export const WEEK_TIMEOUT_MS = 15_000;

/** Data younger than this is kept when the page becomes visible again (quick tab or app switches). */
export const VISIBLE_AFTER_MS = 30_000;

/** Data older than this is refetched when the page regains focus. */
export const STALE_AFTER_MS = 5 * 60_000;

/**
 * What asks for a refetch:
 * - `clock`: the periodic check (only a change of the tenant's day counts);
 * - `visible`: the page may have missed changes, unless its data is younger than `VISIBLE_AFTER_MS`;
 * - `pageshow` (restored from the back/forward cache), `online`: the page may have missed changes;
 * - `app-updated`: a new service worker version took over;
 * - `select-failed`: a selection's outcome is unknown (network error) or the server rejected it;
 * - `focus`: refetch only data older than `STALE_AFTER_MS`.
 */
export type RefreshReason =
  "clock" | "visible" | "pageshow" | "online" | "app-updated" | "select-failed" | "focus";

export type RefreshInput = {
  reason: RefreshReason;
  /** The tenant day the shown week was requested for, and when it arrived; null before the first success. */
  loaded: { day: string; at: number } | null;
  now: Date;
  timeZone: string;
  /** A week request is already on its way: its answer is as fresh as a new one. */
  inFlight: boolean;
  /** A selection is still being saved: an answer now could overwrite the optimistic choice. */
  pending: boolean;
};

/** `fetch` now, `defer` until the pending selections settle, or `skip`. */
export type RefreshDecision = "fetch" | "defer" | "skip";

export function decideRefresh({
  reason,
  loaded,
  now,
  timeZone,
  inFlight,
  pending,
}: RefreshInput): RefreshDecision {
  if (!isDue(reason, loaded, now, timeZone)) return "skip";
  if (inFlight) return "skip";
  return pending ? "defer" : "fetch";
}

function isDue(reason: RefreshReason, loaded: RefreshInput["loaded"], now: Date, timeZone: string): boolean {
  // Without data the error screen offers a retry; events retry too, the clock does not poll
  if (!loaded) return reason !== "clock";
  // The week is requested for the tenant's today, so a new day also covers leaving the week (Sunday → Monday)
  if (tenantToday(now, timeZone) !== loaded.day) return true;
  if (reason === "clock") return false;
  const age = now.getTime() - loaded.at;
  if (reason === "focus") return age >= STALE_AFTER_MS;
  if (reason === "visible") return age >= VISIBLE_AFTER_MS;
  return true;
}
