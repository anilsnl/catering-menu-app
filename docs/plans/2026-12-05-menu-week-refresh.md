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
   - `visible`, `pageshow` (persisted only), `online`, `app-updated` and `select-failed` are always due;
   - `focus` is due when the data is older than 5 minutes; the 30-second `clock` check only on a day change;
   - without loaded data any event but the clock is due (no polling while the week cannot load);
   - a request in flight → `skip` (dedupe); a selection being saved → `defer`.
2. `WeekProvider` wires the events and the clock to `decideRefresh`. A background refetch keeps the shown week
   (no loading state), so scroll and focus stay; a failed one keeps the old data. An answer requested before a
   selection started is discarded and requested again once the selections settle, so it cannot overwrite an
   optimistic choice.
3. `select` after a network error rolls back, shows the error and requests a refetch; if the refetched week shows the
   selection was saved, the error is cleared.
4. `sw-client` gains `onUpdated` (called after each activated new version, not the first install); the menu's
   `boot.ts` forwards it through `pwa/state.ts › appUpdated` to the provider.
5. Independent of #178 (`days[].removed_selections`).

## Tests

- Vitest: `weekRefresh.test.ts` (tenant midnight vs UTC, Sunday → Monday, each reason, the 5-minute focus limit,
  in-flight dedupe, pending defer, no data); `sw-client.test.ts` (`onUpdated` after activation, not on first install).
- Playwright `week-refresh.spec.ts` with `page.clock` and a week mock that answers for the requested day: midnight
  and week-end rollover each make one new `employee_week` call (none before); visible/focus/online in one burst make
  one call and keep focus and scroll; persisted `pageshow`; focus only after 5 minutes; no refetch while a selection
  is held, one after it settles; a lost `employee_select` answer shows the saved selection after the refetch.
