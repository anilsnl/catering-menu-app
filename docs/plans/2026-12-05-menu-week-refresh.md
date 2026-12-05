# Menu: refresh the week when the day or week changes (#167)

The menu fetched its week once. A page that stays open (a "remember me" tab, a tab restored by the mobile browser,
the installed app, which does not reload when it returns from the background) showed yesterday's or last week's
days, all closed, with no hint to reload. After a network error, `select` rolled back to the pre-tap state although
the server may have saved the selection.

## Design

1. Pure decision, `apps/menu/src/weekRefresh.ts › decideRefresh(reason, loaded, now, inFlight, pending)` returns
   `fetch`, `defer` or `skip`:
   - a change of the tenant's day (time zone from `tenant.json`) since the week was requested is always due; the
     request is for today's week, so this also covers leaving the week (Sunday → Monday) without a separate check
     that could loop if the server answered another week;
   - `pageshow` (persisted only), `online`, `app-updated` and `select-failed` are always due; `visible` unless the
     data is younger than 30 s (quick tab switches);
   - `focus` is due when the data is older than 5 minutes; the 30-second `clock` check only on a day change;
   - without loaded data any event but the clock is due (no polling while the week cannot load);
   - a request in flight → `skip` (dedupe); a selection being saved → `defer`.
2. `WeekProvider` wires the events and the clock to `decideRefresh`. A background refetch keeps the shown week
   (no loading state), so scroll and focus stay; a failed one keeps the old data. An answer requested before a
   selection started is discarded and requested again once the selections settle, so it cannot overwrite an
   optimistic choice.
3. `select` after a network error keeps the choice on screen with a neutral "checking" status and requests a
   refetch. The server's week decides: saved → nothing more; not saved → revert and show "not saved"; the check
   fails too → revert to the state before the tap and show "unconfirmed" (outcome unknown). No flicker and no
   "not saved" message that may be wrong.
3a. A week request is given up after 15 s (`AbortController` plus a timer rather than `AbortSignal.timeout`:
   supported by every targeted browser and driven by `page.clock` in tests), so a stalled request cannot block
   all later refetches.
4. `sw-client` gains `onUpdated` (called after each activated new version, not the first install); the menu's
   `boot.ts` forwards it through `pwa/state.ts › appUpdated` to the provider.
5. Independent of #178 (`days[].removed_selections`).

## Review follow-up (panel report 2026-12-05)

- Major: e2e for the stale-answer guard (hold the week answer, tap, release; the tap stays and a third call
  follows); it fails with the guard removed.
- Minors: request timeout, the "checking" state instead of the rollback flicker, a Vitest for the service worker
  wiring (`pwa/boot.test.ts`). Polish: `timezoneId` in the day-change tests, the 30-second floor for `visible`,
  a settle wait before the negative assertion.
- Not done: extracting the provider's refs into a framework-free controller (polish 9); listed in the PR.

## Tests

- Vitest: `weekRefresh.test.ts` (tenant midnight vs UTC, Sunday → Monday, each reason, the 5-minute focus limit,
  in-flight dedupe, pending defer, no data); `sw-client.test.ts` (`onUpdated` after activation, not on first install).
- Playwright `week-refresh.spec.ts` with `page.clock` and a week mock that answers for the requested day: midnight
  and week-end rollover each make one new `employee_week` call (none before); visible/focus/online in one burst make
  one call and keep focus and scroll; persisted `pageshow`; focus only after 5 minutes; no refetch while a selection
  is held, one after it settles; a lost `employee_select` answer shows the saved selection after the refetch.
