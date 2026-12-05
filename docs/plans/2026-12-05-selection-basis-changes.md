# Plan — Selections when their basis changes (#151)

Database only. Owner decisions: `knowledge/raw/2026-12-05-security-and-design-decisions.md` (open questions 39–42).
UI wiring (confirm dialogs with counts, the menu notice) is a follow-up.

## Problem

A selection is validated once, when the employee makes it (`validate_selection`: active employee, service day,
before the cutoff, dish on the published menu). Nothing re-checks it when that basis changes, so the kitchen outputs,
labels and reconciliation kept counting selections after an employee was deactivated or moved, a dish was removed
from an unlocked published day, a week went back to draft, a service day was closed or a firm's package changed.
Only `deactivate_dish` cleaned up.

## Rule

A selection is **open** until its firm's cutoff for that day (`selection_deadline`); after that it is final and is
never changed (decision 4). Two mechanisms:

1. **Read-time rule** (one definition, `app.counted_selection_keys`): a selection counts when, on a service day, its
   dish is on the *published* menu of the package it was chosen from. Every reader of selection counts uses it.
   Selections whose package was deleted are history and count as stored.
2. **Write-time removal** of open selections that can never be valid again, in `after` triggers, so every path
   (screens, RPCs, maintenance) behaves the same.

`selections.package_id` records the package the selection was chosen from. Without it the read-time rule would have
to use the firm's *current* package, and a package change would rewrite the firm's history.

| Case | Decision | Why |
|---|---|---|
| (a) employee deactivated or moved to another firm; firm deactivated | Delete open selections | They can never be valid again; final ones stay (already cooked and delivered) |
| (b) dish removed from (or moved within) an unlocked published day | Delete open selections + notice | Owner decision 2; the employee chooses again until the cutoff |
| (c) published week back to draft | Keep; not counted while draft; on republish, open selections whose dish left the menu are deleted + notice | Owner decision 1 |
| (d) service day closed | Keep; not counted while closed; reopening restores them | Undo must work (#125); reconciliation already hid closed days |
| (e) firm's package changed | Delete open selections made under the old package + notice | Read-time exclusion cannot work: once the day locks the old selection would count again |

Partial days are delivered as chosen (decision 3): removal is per category, other categories stay.

## Data

- `selections.package_id uuid not null`, set by `validate_selection` from the firm (like `firm_id`). Backfill: the
  firm's current package if its published menu had the dish that day, else a package whose published menu had it,
  else the firm's current package. No foreign key: deleting a package must keep the history.
- `app.selection_notices (employee_id, day, category_id, dish_id, created_at)`, primary key
  `(employee_id, day, category_id)`. Not exposed to the API; read only through `employee_week`.

## Readers made consistent

`daily_portions`, `firm_participation`, `monthly_reconciliation`, `print_firms`, `print_portions`,
`print_selections`, `employee_week` (selections and the new `removed_selections`), `dish_future_usage` (counts by the
selection's package).

## Previews (read-only, for the confirm dialogs)

`employee_selection_impact`, `firm_selection_impact`, `menu_item_selection_impact`,
`weekly_menu_selection_impact` (`on_menu`, `off_menu`), `service_day_selection_impact`.

## Tests

pgTAP `selection_basis.test.sql` first (red on the stand-in), then the migration. Far-future (2094) days for open
selections, a 2020 day for final ones, and the current week for the employee RPC path (`employee_select` only accepts
the current week). Existing fixtures that select dishes that were never on a menu get a published menu.

## Addendum: owner answers of 2026-12-05 (`knowledge/raw/2026-12-05-owner-answers-sessions-and-days.md`)

- **Republished week.** A firm's day whose cutoff passed while the week was a draft is not counted after
  republishing. `weekly_menus.unpublished_at` (server-owned) records when the week last went back to draft;
  `app.cutoff_passed_while_draft(deadline, unpublished_at, published_at)` is the test. `app.counted_selection_keys`
  gains `firm_id` (the cutoff is per firm) and is built from the distinct selection keys in the range; every reader
  joins on the firm too. `weekly_menu_selection_impact.on_menu` applies the same test.
- **Day lock.** A day's open/closed state locks at its first cutoff (`app.service_day_lock_time`, the earlier of the
  default cutoff and the earliest active firm cutoff). `enforce_past_day_lock` raises hint `day_locked` (past days keep
  `past_day`; messages now English); `freeze_past_service_days` also freezes today once it is locked. UI: the hint is
  mapped in Settings › calendar and the weekly menu.
- **Tests first.** `selection_basis.test.sql` gains both cases (red: the column did not exist; mutations of the rule
  and of the lock time fail 8 and 5 assertions). Fixtures that open or close today use `app.bypass_past_day`, and
  `past_day_lock.test.sql` uses tomorrow for "not yet locked", so the suite does not depend on the time of day.

## Addendum: engineering review of PR #178 (`eng-audit/pr178-review.md`)

- **D1 backfill:** package from the firm's history in `settings_audit` at the time of the choice; final rows that
  match no published menu get `app.legacy_package_id()` (counted as stored, as before); one-off clean-up of open rows
  (`app.remove_stale_open_selections`). pgTAP `selection_package_backfill.test.sql`, including the reproduction.
- **D2:** `menu_edit_deadline` also takes the firms with selections of the package that day.
- **D5:** missed draft days are recorded on republishing (`app.weekly_menu_missed_days`); today's day lock is recorded
  before a cutoff, activity or time zone change can move it (`app.service_day_locks`).
- **D3:** `validate_selection` locks the employee and firm rows `FOR SHARE`.
- **D4:** `counted_selection_keys` takes optional firm and employee filters.
- **S1/S2/D7/D8/D6/C1/C3:** notices removed on anonymization and firm deactivation by trigger; the rule is security
  invoker and `monthly_reconciliation` security definer; per firm-day deadlines in the week preview; deleting a
  reverted week removes the kept open selections; time-independent fixtures and a "today not yet locked" test; the
  dish deactivation dialog counts only published days' choices; English titles on rewritten pgTAP lines.
