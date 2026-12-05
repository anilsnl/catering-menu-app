-- #151 Selections when their basis changes (database review #137). Owner decisions of 2026-12-05, open questions
-- 39–42, source knowledge/raw/2026-12-05-security-and-design-decisions.md; and the later answers on a firm's day
-- missed while its week was a draft and on a day's state locking at its first cutoff, source
-- knowledge/raw/2026-12-05-owner-answers-sessions-and-days.md.
--
-- A selection was validated once, when the employee made it (validate_selection). When its basis changed later the
-- row stayed and the kitchen outputs, labels and reconciliation kept counting it: after the employee was deactivated
-- or moved, a dish was removed from an unlocked published day, a published week went back to draft, a service day
-- was closed or the firm's package changed. Only deactivate_dish cleaned up.
--
-- Terms. A selection is *open* until its firm's cutoff for that day (selection_deadline). After that it is *final*:
-- the kitchen printed it and it was delivered. Final and past selections are never changed here (decision 4).
--
-- Two mechanisms:
--
-- 1. Read-time rule, defined once in app.counted_selection_keys: a selection counts when, on a service day, its
--    dish is on the published menu of the package it was chosen from, and its firm's cutoff for that day did not
--    pass while that week was back in draft (c). Every reader of selection counts joins it: daily_portions,
--    firm_participation, monthly_reconciliation, print_firms, print_portions, print_selections and employee_week.
--    The rule is the write-time rule of validate_selection without the cutoff and activity checks, so it also covers
--    races between an employee's choice and an admin's change. Selections whose package was deleted (possible once
--    no firm uses it) are history and count as stored; packages.test.sql relies on this.
-- 2. Write-time removal of open selections that can never be valid again, in after triggers so every path
--    (screens, RPCs, maintenance) behaves the same. Removals caused by a menu change leave a notice for the
--    employee (app.selection_notices), returned by employee_week until they choose again or the cutoff passes.
--
-- Per case:
--
-- (a) Employee deactivated or moved to another firm; firm deactivated: open selections are deleted. They can never
--     be valid again (the employee cannot sign in, or now chooses from another firm's menu). Excluding inactive
--     employees at read time would also hide the final selections of someone deactivated after the cutoff, which
--     were delivered. No notice: the employee cannot act on it.
-- (b) Dish removed from, or moved within, an unlocked published day (also deactivate_dish): open selections of
--     that dish on that day are deleted with a notice; the employee chooses again until the cutoff (decision 2).
--     Other categories of the day stay: a partial day is delivered as chosen (decision 3).
-- (c) Published week back to draft: selections are kept and stop counting while the week is a draft (decision 1);
--     nothing is deleted. When the week is published again they count again for the dishes still on the menu;
--     open selections whose dish left the menu are deleted with a notice. A final day's selection whose dish left
--     the menu stays in the table and is not counted. A firm's day whose cutoff passed while the week was a draft
--     is not counted after republishing: the kitchen never got that list (owner decision). weekly_menus records
--     when the week last went back to draft (unpublished_at). When the week is published again, the firm days whose
--     cutoff fell inside that draft period are recorded in app.weekly_menu_missed_days (only firms with selections
--     of that package and week can be affected), and the read rule excludes them. Recording the decision, rather
--     than recomputing it from the current cutoffs, keeps it stable when a firm's cutoff or package changes later.
-- (d) Service day closed: selections are kept and stop counting while the day is closed; reopening restores them,
--     so an undo works (#125). monthly_reconciliation already hid closed days; the other readers now agree. A day's
--     open/closed state cannot change once its first cutoff has passed (owner decision; see (f)), as for past
--     days (#100, app.past_day_bypassed), so a closure never hides selections that were already printed.
-- (e) Firm's package changed: open selections chosen under the old package are deleted with a notice; the
--     employees choose again from the new menu. Excluding them at read time would also hide the final selections
--     made under the old package; those keep counting, so the firm's history does not change.
--
-- (f) A day's open/closed state locks at its first cutoff (app.service_day_lock_time: the earlier of the tenant
--     default cutoff and the earliest cutoff of an active firm, i.e. menu_edit_deadline across all packages). The
--     past-day trigger rejects closing or reopening it with hint day_locked (past days keep hint past_day); a
--     default workdays change freezes it like a past day (app.freeze_past_service_days). Same maintenance bypass.
--     The lock is monotonic: a change to a firm's cutoff or activity, or to the tenant's default cutoff or time
--     zone, made after today's lock first records the lock (app.service_day_locks), so it cannot reopen the day.
--
-- Final selections stay counted (review of #178, D2): the menu lock (menu_edit_deadline, and so the menu item and
-- week locks) also takes the cutoffs of the firms that have selections of that package on that day, not only of the
-- package's current active firms. A firm that moved to another package or was deactivated after its cutoff keeps
-- that package's day locked, so its final selections cannot lose their menu.
--
-- Rows made before this migration (review of #178, D1): their package is rebuilt from the firm's package history in
-- settings_audit at the time of the choice (app.backfill_selection_package). A final row whose package's published
-- menu does not list the dish (a dish removed from a published day before #151) gets app.legacy_package_id(), a
-- package id that never exists, so the history branch of the read rule keeps counting it exactly as before. Open rows
-- that the rules above would already have removed are removed once at the end (app.remove_stale_open_selections).
--
-- selections.package_id records that package. The read-time rule needs it: the firm's current package would rewrite
-- the history of a firm that changed packages. It has no foreign key: deleting a package must keep the history, and
-- an "on delete set null" would rewrite the rows through the selection triggers.
--
-- Before applying (review of #178, D14): how many open selections the one-off clean-up at the end will delete, and
-- why. Read-only; run it on the project before this migration (it does not use anything this migration adds). The
-- migration itself reports the number with RAISE NOTICE.
--
--   with ts as (select timezone from public.tenant_settings where id),
--   open_rows as (
--     select s.*, public.selection_deadline(s.firm_id, s.day) as deadline
--     from public.selections s, ts
--     where s.day >= (now() at time zone ts.timezone)::date
--   ),
--   o as (
--     select r.*, coalesce(
--       (select (a.changes -> 'package_id' ->> 'new')::uuid from public.settings_audit a
--        where a.table_name = 'firms' and a.row_key = r.firm_id::text and a.changes ? 'package_id'
--          and a.at <= least(r.updated_at, r.deadline)
--        order by a.at desc, a.id desc limit 1),
--       (select (a.changes -> 'package_id' ->> 'old')::uuid from public.settings_audit a
--        where a.table_name = 'firms' and a.row_key = r.firm_id::text and a.changes ? 'package_id'
--          and a.at > least(r.updated_at, r.deadline)
--        order by a.at, a.id limit 1),
--       (select f.package_id from public.firms f where f.id = r.firm_id)
--     ) as package_id
--     from open_rows r
--     where now() < r.deadline
--   )
--   select case
--       when not e.is_active or not f.is_active or e.firm_id <> o.firm_id then 'a: inactive or moved, no notice'
--       when o.package_id <> f.package_id then 'e: chosen under the old package, notice'
--       when exists (
--         select 1 from public.weekly_menus wm
--         where wm.package_id = o.package_id and wm.status = 'published'
--           and o.day between wm.week_start and wm.week_start + 6
--           and not exists (
--             select 1 from public.menu_items mi
--             where mi.weekly_menu_id = wm.id
--               and mi.day = o.day and mi.category_id = o.category_id and mi.dish_id = o.dish_id))
--         then 'b: dish not on the published week, notice'
--       when not exists (
--         select 1 from public.weekly_menus wm
--         where wm.package_id = o.package_id and o.day between wm.week_start and wm.week_start + 6)
--         then 'b: package has no week, notice'
--     end as removed_because,
--     count(*) as selections
--   from o
--   join public.employees e on e.id = o.employee_id
--   join public.firms f on f.id = o.firm_id
--   group by 1
--   order by 1;
--
-- The row with an empty removed_because is the open selections that stay.
--
-- Read-only previews give the admin the affected count before an action (decision 5, like #125's confirmations):
-- employee_selection_impact, firm_selection_impact, menu_item_selection_impact, weekly_menu_selection_impact,
-- service_day_selection_impact. The confirm dialogs and the menu notice are UI follow-ups.

-- ---------------------------------------------------------------------------
-- selections.package_id
-- ---------------------------------------------------------------------------
alter table public.selections add column package_id uuid;
comment on column public.selections.package_id is
  'Package whose published menu the selection was chosen from (#151). No foreign key: history outlives the package.';

-- Marks a selection made before this migration whose package could not be established and whose day was already
-- final. No package ever has this id (constraint below); the read rule counts a selection whose package does not
-- exist as stored, so such a row keeps counting as it did before.
create function app.legacy_package_id()
returns uuid
language sql
immutable
set search_path = ''
as $$
  select '00000000-0000-0000-0000-000000000000'::uuid;
$$;
alter table public.packages
  add constraint packages_id_not_legacy check (id <> '00000000-0000-0000-0000-000000000000'::uuid);

-- A firm's package at a moment, from its history in settings_audit (firms_audit records package_id with the old and
-- new value): the last change at or before p_at, else the first change after it (its old value), else the current
-- package. Ties on the same instant are ordered by the audit id.
create function app.firm_package_at(p_firm_id uuid, p_at timestamptz)
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select (a.changes -> 'package_id' ->> 'new')::uuid
      from public.settings_audit a
      where a.table_name = 'firms' and a.row_key = p_firm_id::text and a.changes ? 'package_id' and a.at <= p_at
      order by a.at desc, a.id desc
      limit 1
    ),
    (
      select (a.changes -> 'package_id' ->> 'old')::uuid
      from public.settings_audit a
      where a.table_name = 'firms' and a.row_key = p_firm_id::text and a.changes ? 'package_id' and a.at > p_at
      order by a.at, a.id
      limit 1
    ),
    (select f.package_id from public.firms f where f.id = p_firm_id)
  );
$$;

-- package_id for a selection made before this column existed. The package is the firm's at the time of the choice
-- (the row's updated_at, at most its deadline). It is kept when the package no longer exists (history, counted as
-- stored), when its published menu lists the dish that day, or when the row is still open (the one-off clean-up at
-- the end decides). A final row that matches no published menu of that package was counted before #151 and must stay
-- counted: it gets app.legacy_package_id(). No other package is guessed.
create function app.backfill_selection_package(
  p_firm_id uuid,
  p_day date,
  p_category_id smallint,
  p_dish_id uuid,
  p_chosen_at timestamptz
)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_deadline timestamptz := public.selection_deadline(p_firm_id, p_day);
  v_package uuid := app.firm_package_at(p_firm_id, least(p_chosen_at, v_deadline));
begin
  if not exists (select 1 from public.packages p where p.id = v_package) then
    return v_package;
  end if;
  if exists (
    select 1
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = v_package and wm.status = 'published'
      and mi.day = p_day and mi.category_id = p_category_id and mi.dish_id = p_dish_id
  ) then
    return v_package;
  end if;
  if now() < v_deadline then
    return v_package;
  end if;
  return app.legacy_package_id();
end;
$$;

revoke execute on function
  app.firm_package_at(uuid, timestamptz),
  app.backfill_selection_package(uuid, date, smallint, uuid, timestamptz)
from public, anon, authenticated;

-- Without the row triggers: validate_selection would point firm_id and package_id at the employee's current firm, and
-- selections_touch would move updated_at (employee_last_selection). One pass; the table is write-locked for it.
alter table public.selections disable trigger selections_validate;
alter table public.selections disable trigger selections_touch;
update public.selections s
set package_id = app.backfill_selection_package(s.firm_id, s.day, s.category_id, s.dish_id, s.updated_at);
alter table public.selections enable trigger selections_validate;
alter table public.selections enable trigger selections_touch;
alter table public.selections alter column package_id set not null;
-- The menu lock and the package's open selections are looked up by package and day.
create index selections_package_day_idx on public.selections (package_id, day);

-- ---------------------------------------------------------------------------
-- weekly_menus.unpublished_at (c)
-- ---------------------------------------------------------------------------
alter table public.weekly_menus add column unpublished_at timestamptz;
comment on column public.weekly_menus.unpublished_at is
  'When the week last went from published back to draft (#151); null if it never did. Set by the server.';

-- Server-owned like published_at: set when a published week goes back to draft, kept otherwise. Maintenance with the
-- menu lock bypass may set it explicitly (corrections; tests, where now() is fixed within the transaction).
-- Security invoker, so app.menu_lock_bypassed sees the caller.
create function app.track_weekly_menu_unpublished_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not app.menu_lock_bypassed() then
      new.unpublished_at := null;
    end if;
  elsif app.menu_lock_bypassed() and new.unpublished_at is distinct from old.unpublished_at then
    return new;
  elsif old.status = 'published' and new.status <> 'published' then
    new.unpublished_at := now();
  else
    new.unpublished_at := old.unpublished_at;
  end if;
  return new;
end;
$$;
revoke execute on function app.track_weekly_menu_unpublished_at() from public, anon, authenticated;

create trigger weekly_menus_unpublished_at
  before insert or update on public.weekly_menus
  for each row execute function app.track_weekly_menu_unpublished_at();

-- Whether a firm's cutoff for a day (p_deadline) passed while the week was back in draft: after it went back to draft
-- (p_unpublished_at) and no later than it was published again (p_published_at; null for a week that is a draft now:
-- publishing it now). Then the kitchen never got that firm's list for the day.
create function app.cutoff_passed_while_draft(
  p_deadline timestamptz,
  p_unpublished_at timestamptz,
  p_published_at timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_unpublished_at is not null
     and p_deadline > p_unpublished_at
     and p_deadline <= coalesce(p_published_at, now());
$$;
revoke execute on function app.cutoff_passed_while_draft(timestamptz, timestamptz, timestamptz)
from public, anon, authenticated;

-- Firm days of a week that the kitchen never got because the firm's cutoff passed while the week was a draft. Written
-- when the week is published again (weekly_menus trigger below), never recomputed: later cutoff or package changes
-- must not change which days were missed. Read by the counting rule; only catering admins (and the definer readers)
-- see it.
create table app.weekly_menu_missed_days (
  weekly_menu_id uuid not null references public.weekly_menus (id) on delete cascade,
  firm_id uuid not null references public.firms (id) on delete cascade,
  day date not null,
  recorded_at timestamptz not null default now(),
  primary key (weekly_menu_id, firm_id, day)
);
alter table app.weekly_menu_missed_days enable row level security;
revoke all on app.weekly_menu_missed_days from public, anon, authenticated;
grant select on app.weekly_menu_missed_days to authenticated, service_role;
create policy read on app.weekly_menu_missed_days for select to authenticated
  using ((select app.is_catering_admin()));

-- Same rules as before (#5, #21); additionally records the package, like firm_id, from the employee's firm. The
-- employee and firm rows are locked FOR SHARE until the choice commits (review of #178, D3): a concurrent
-- deactivation, move or package change waits for it, and its after trigger, whose statements take a new snapshot,
-- then sees the committed choice and removes it. Without the lock, a choice that read the old state could commit
-- after that trigger ran and survive.
create or replace function public.validate_selection()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_firm_id uuid;
  v_package_id uuid;
  v_active boolean;
  v_today date;
begin
  select e.firm_id, f.package_id, (e.is_active and f.is_active)
    into v_firm_id, v_package_id, v_active
  from public.employees e
  join public.firms f on f.id = e.firm_id
  where e.id = new.employee_id
  for share of e, f;

  new.firm_id := v_firm_id;
  new.package_id := v_package_id;

  if current_setting('app.bypass_selection_rules', true) = 'on'
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if not v_active then
    raise exception 'The employee or the firm is not active' using errcode = 'P0001', hint = 'inactive';
  end if;
  if not public.is_service_day(new.day) then
    raise exception 'This day is not a service day' using errcode = 'P0001', hint = 'closed_day';
  end if;
  if now() >= public.selection_deadline(v_firm_id, new.day) then
    raise exception 'The cutoff for this day has passed' using errcode = 'P0001', hint = 'cutoff_passed';
  end if;
  v_today := (now() at time zone (select timezone from public.tenant_settings where id))::date;
  if date_trunc('week', new.day) <> date_trunc('week', v_today) then
    raise exception 'Selection for this week is not open yet' using errcode = 'P0001', hint = 'not_open_yet';
  end if;
  if not exists (
    select 1
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = v_package_id
      and wm.status = 'published'
      and mi.day = new.day
      and mi.category_id = new.category_id
      and mi.dish_id = new.dish_id
  ) then
    raise exception 'The dish is not on this day''s menu' using errcode = 'P0001', hint = 'not_on_menu';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Notices: an employee's open choice removed by a menu change
-- ---------------------------------------------------------------------------
-- One row per employee, day and category; a later removal in the same category replaces it. Not exposed to the API:
-- the employee reads it through employee_week (session-scoped), which shows it until the employee chooses again in
-- that category or clears it (employee_select deletes it) or the day's cutoff passes. The nightly purge drops past
-- days. Personal data like a selection (docs/kvkk/veri-envanteri.md).
create table app.selection_notices (
  employee_id uuid not null references public.employees (id) on delete cascade,
  day date not null,
  category_id smallint not null references public.categories (id),
  dish_id uuid not null references public.dishes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (employee_id, day, category_id)
);
alter table app.selection_notices enable row level security;
revoke all on app.selection_notices from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Today in the tenant's time zone.
create function app.tenant_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone ts.timezone)::date from public.tenant_settings ts where ts.id;
$$;

-- The read-time rule: keys (package, firm, day, category, dish) under which a selection counts on the days
-- p_from..p_to. A selection counts when it joins one of these keys. The keys come from the selections themselves (one
-- per distinct choice); p_firm_id and p_employee_id narrow them to the selections the caller will join, so a reader
-- of one firm or one employee does not build the whole tenant's keys (review of #178, D4).
-- Security invoker (review of #178, S2): it sees what the caller sees. The readers that run for callers who cannot
-- read the menu (monthly_reconciliation for firm admins, employee_week for employees) are security definer with
-- their own scope checks.
create function app.counted_selection_keys(
  p_from date,
  p_to date,
  p_firm_id uuid default null,
  p_employee_id uuid default null
)
returns table (package_id uuid, firm_id uuid, day date, category_id smallint, dish_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  -- is_service_day once per day, not once per selection row (a month of selections is tens of thousands of rows).
  with service_days as materialized (
    select p_from + g.i as day
    from generate_series(0, p_to - p_from) as g(i)
    where public.is_service_day(p_from + g.i)
  ),
  chosen as materialized (
    select distinct s.package_id, s.firm_id, s.day, s.category_id, s.dish_id
    from public.selections s
    join service_days sd on sd.day = s.day
    where s.day between p_from and p_to
      and (p_firm_id is null or s.firm_id = p_firm_id)
      and (p_employee_id is null or s.employee_id = p_employee_id)
  ),
  -- Each package, firm and day with the package's published week, unless that firm day was missed while the week
  -- was back in draft (app.weekly_menu_missed_days).
  listed as materialized (
    select fd.package_id, fd.firm_id, fd.day, wm.id as weekly_menu_id
    from (select distinct c.package_id, c.firm_id, c.day from chosen c) fd
    join public.weekly_menus wm
      on wm.package_id = fd.package_id
     and wm.status = 'published'
     and fd.day between wm.week_start and wm.week_start + 6
    where not exists (
      select 1
      from app.weekly_menu_missed_days md
      where md.weekly_menu_id = wm.id and md.firm_id = fd.firm_id and md.day = fd.day
    )
  )
  -- The dish is on that published menu.
  select c.package_id, c.firm_id, c.day, c.category_id, c.dish_id
  from chosen c
  join listed l on l.package_id = c.package_id and l.firm_id = c.firm_id and l.day = c.day
  where exists (
    select 1
    from public.menu_items mi
    where mi.weekly_menu_id = l.weekly_menu_id
      and mi.day = c.day and mi.category_id = c.category_id and mi.dish_id = c.dish_id
  )
  union all
  -- History: the package was deleted together with its menus, or the row predates this rule and matched no menu
  -- (app.legacy_package_id()); such selections count as stored.
  select c.package_id, c.firm_id, c.day, c.category_id, c.dish_id
  from chosen c
  where not exists (select 1 from public.packages p where p.id = c.package_id);
$$;

-- Open selections (today or later, before the firm's cutoff for the day) matching every filter given. The deadline
-- is computed once per firm and day, not once per row: a package's week can hold thousands of selections.
create function app.open_selections(
  p_employee_id uuid default null,
  p_firm_id uuid default null,
  p_package_id uuid default null,
  p_from date default null,
  p_to date default null
)
returns setof public.selections
language sql
stable
set search_path = ''
as $$
  with candidates as materialized (
    select s.*
    from public.selections s
    where s.day >= greatest(app.tenant_today(), coalesce(p_from, '-infinity'::date))
      and s.day <= coalesce(p_to, 'infinity'::date)
      and (p_employee_id is null or s.employee_id = p_employee_id)
      and (p_firm_id is null or s.firm_id = p_firm_id)
      and (p_package_id is null or s.package_id = p_package_id)
  ),
  firm_days as materialized (
    select d.firm_id, d.day, public.selection_deadline(d.firm_id, d.day) as deadline
    from (select distinct c.firm_id, c.day from candidates c) d
  )
  select c.*
  from candidates c
  join firm_days fd on fd.firm_id = c.firm_id and fd.day = c.day
  where now() < fd.deadline;
$$;

-- Open selections of a package on p_from..p_to whose dish is not on that package's published menu for the day:
-- removed after a menu change of a published week.
create function app.open_selections_off_menu(p_package_id uuid, p_from date, p_to date)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select o.id
  from app.open_selections(p_package_id => p_package_id, p_from => p_from, p_to => p_to) o
  where not exists (
    select 1
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = o.package_id and wm.status = 'published'
      and mi.day = o.day and mi.category_id = o.category_id and mi.dish_id = o.dish_id
  );
$$;

-- Deletes the given selections and returns how many; with p_notify, leaves a notice per removed choice.
create function app.remove_selections(p_ids uuid[], p_notify boolean)
returns integer
language sql
volatile
set search_path = ''
as $$
  with removed as (
    delete from public.selections s
    where s.id = any (p_ids)
    returning s.employee_id, s.day, s.category_id, s.dish_id
  ),
  noticed as (
    insert into app.selection_notices (employee_id, day, category_id, dish_id)
    select r.employee_id, r.day, r.category_id, r.dish_id
    from removed r
    where p_notify
    on conflict (employee_id, day, category_id)
    do update set dish_id = excluded.dish_id, created_at = now()
  )
  select count(*)::integer from removed;
$$;

revoke execute on function
  app.tenant_today(),
  app.open_selections(uuid, uuid, uuid, date, date),
  app.open_selections_off_menu(uuid, date, date),
  app.remove_selections(uuid[], boolean)
from public, anon, authenticated;
revoke execute on function app.counted_selection_keys(date, date, uuid, uuid) from public, anon;
grant execute on function app.counted_selection_keys(date, date, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Write-time removal (security definer: the action's caller, e.g. a firm admin deactivating an employee, cannot
-- delete selections or write notices itself)
-- ---------------------------------------------------------------------------

-- (b) A dish removed from, or moved within, a published week. A draft week keeps its selections (c); the check runs
-- when it is published. When the whole week is deleted the week row is already gone here and the weekly_menus
-- trigger handles it.
create function app.remove_selections_after_menu_item_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_package_id uuid;
begin
  select wm.package_id into v_package_id
  from public.weekly_menus wm
  where wm.id = old.weekly_menu_id and wm.status = 'published';
  if found then
    perform app.remove_selections(array(select app.open_selections_off_menu(v_package_id, old.day, old.day)), true);
  end if;
  return null;
end;
$$;

create trigger menu_items_remove_selections_on_delete
  after delete on public.menu_items
  for each row execute function app.remove_selections_after_menu_item_change();

-- Reordering (sort) changes nothing.
create trigger menu_items_remove_selections_on_update
  after update of weekly_menu_id, day, category_id, dish_id on public.menu_items
  for each row
  when (
    old.weekly_menu_id is distinct from new.weekly_menu_id
    or old.day is distinct from new.day
    or old.category_id is distinct from new.category_id
    or old.dish_id is distinct from new.dish_id
  )
  execute function app.remove_selections_after_menu_item_change();

-- (c) A week published (again): first the firm days whose cutoff passed while it was a draft are recorded (they
-- are not counted), then open selections whose dish is not on the menu are removed with a notice. Going back to
-- draft removes nothing. A published week that is deleted (allowed while no day is locked) or moved loses its menu:
-- its open selections are removed with a notice. So does deleting a week that went back to draft (review of #178,
-- D8): the selections it kept could never count again.
create function app.remove_selections_after_weekly_menu_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and old.status <> 'published' and old.unpublished_at is not null then
    perform app.remove_selections(
      array(select app.open_selections_off_menu(old.package_id, old.week_start, old.week_start + 6)), true);
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.status = 'published' then
    if tg_op = 'DELETE'
       or (new.status = 'published' and (new.package_id, new.week_start) is distinct from (old.package_id, old.week_start)) then
      perform app.remove_selections(
        array(select app.open_selections_off_menu(old.package_id, old.week_start, old.week_start + 6)), true);
    end if;
  end if;

  if tg_op = 'UPDATE' and old.status <> 'published' and new.status = 'published' and new.unpublished_at is not null then
    insert into app.weekly_menu_missed_days (weekly_menu_id, firm_id, day)
    select new.id, fd.firm_id, fd.day
    from (
      select distinct s.firm_id, s.day
      from public.selections s
      where s.package_id = new.package_id and s.day between new.week_start and new.week_start + 6
    ) fd
    where app.cutoff_passed_while_draft(
      public.selection_deadline(fd.firm_id, fd.day), new.unpublished_at, new.published_at)
    on conflict do nothing;
  end if;

  if tg_op in ('INSERT', 'UPDATE') and new.status = 'published' then
    if tg_op = 'INSERT'
       or old.status <> 'published'
       or (new.package_id, new.week_start) is distinct from (old.package_id, old.week_start) then
      perform app.remove_selections(
        array(select app.open_selections_off_menu(new.package_id, new.week_start, new.week_start + 6)), true);
    end if;
  end if;
  return null;
end;
$$;

create trigger weekly_menus_remove_selections
  after insert or update of status, package_id, week_start or delete on public.weekly_menus
  for each row execute function app.remove_selections_after_weekly_menu_change();

-- (a) An employee deactivated or moved to another firm. Their notices go too: they cannot act on them, or they refer
-- to the old firm's menu. Anonymization (KVKK erasure) also fires it, even for an employee who was already inactive,
-- so the notices never outlive the erasure (review of #178, S1). A trigger rather than a line in anonymize_employee:
-- #171 re-creates that function, and a trigger holds whichever migration runs last.
create function app.remove_selections_after_employee_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.remove_selections(array(select o.id from app.open_selections(p_employee_id => new.id) o), false);
  delete from app.selection_notices where employee_id = new.id;
  return null;
end;
$$;

create trigger employees_remove_open_selections
  after update of is_active, firm_id, anonymized_at on public.employees
  for each row
  when (
    (old.is_active and not new.is_active)
    or old.firm_id is distinct from new.firm_id
    or (old.anonymized_at is null and new.anonymized_at is not null)
  )
  execute function app.remove_selections_after_employee_change();

-- (a) A firm deactivated: its employees cannot sign in or choose; their notices go too (review of #178, S1). (e) A
-- firm's package changed: its employees choose from another menu now; they get a notice and can choose again until
-- the cutoff.
create function app.remove_selections_after_firm_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active then
    perform app.remove_selections(array(select o.id from app.open_selections(p_firm_id => new.id) o), false);
    delete from app.selection_notices n
    using public.employees e
    where e.id = n.employee_id and e.firm_id = new.id;
  elsif old.package_id is distinct from new.package_id then
    perform app.remove_selections(
      array(select o.id from app.open_selections(p_firm_id => new.id) o where o.package_id <> new.package_id), true);
  end if;
  return null;
end;
$$;

create trigger firms_remove_open_selections
  after update of is_active, package_id on public.firms
  for each row
  when ((old.is_active and not new.is_active) or old.package_id is distinct from new.package_id)
  execute function app.remove_selections_after_firm_change();

revoke execute on function
  app.remove_selections_after_menu_item_change(),
  app.remove_selections_after_weekly_menu_change(),
  app.remove_selections_after_employee_change(),
  app.remove_selections_after_firm_change()
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Readers of selection counts: one rule (app.counted_selection_keys)
-- ---------------------------------------------------------------------------

-- daily_portions and firm_participation are catering admin reports, like print_* (review of #178, D10). The counting
-- rule is security invoker and needs to see the menu and the packages; for any other role it would count wrongly, so
-- they reject other roles instead of returning numbers.
create or replace function public.daily_portions(p_day date)
returns table (category_id smallint, dish_id uuid, portions bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  select s.category_id, s.dish_id, count(*)::bigint
  from public.selections s
  join app.counted_selection_keys(p_day, p_day) k
    on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
       and k.category_id = s.category_id and k.dish_id = s.dish_id
  where s.day = p_day
  group by s.category_id, s.dish_id
  order by s.category_id, count(*) desc;
end;
$$;

create or replace function public.firm_participation(p_day date)
returns table (firm_id uuid, selected_employees bigint, active_employees bigint, deadline timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  with counted as (
    select s.firm_id, count(distinct s.employee_id) as employees
    from public.selections s
    join app.counted_selection_keys(p_day, p_day) k
      on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
         and k.category_id = s.category_id and k.dish_id = s.dish_id
    where s.day = p_day
    group by s.firm_id
  )
  select
    f.id,
    coalesce(c.employees, 0),
    (select count(*) from public.employees e where e.firm_id = f.id and e.is_active),
    public.selection_deadline(f.id, p_day)
  from public.firms f
  left join counted c on c.firm_id = f.id
  where f.is_active
  order by f.name;
end;
$$;

-- Admin reports; RLS gave anon nothing, and anon cannot use the counting rule.
revoke execute on function public.daily_portions(date), public.firm_participation(date) from public, anon;
grant execute on function public.daily_portions(date), public.firm_participation(date) to authenticated, service_role;

-- Security definer (review of #178, S2): firm admins cannot read the menu that the counting rule needs. The scope
-- check below is the only gate, and every query is limited to p_firm_id.
create or replace function public.monthly_reconciliation(p_firm_id uuid, p_month date)
returns table (
  day date,
  selected_employees bigint,
  is_closed boolean,
  active_employees bigint,
  not_selected bigint,
  deadline timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_first date := date_trunc('month', p_month)::date;
  v_next date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_active bigint;
begin
  -- Deny by default: a null firm would make the test null and pass (review of #178, S4).
  if p_firm_id is null
     or not (coalesce((select app.is_catering_admin()), false) or p_firm_id = any (app.firm_ids())) then
    raise exception 'You are not allowed to see this firm''s reconciliation' using errcode = '42501';
  end if;

  select count(*) into v_active from public.employees e where e.firm_id = p_firm_id and e.is_active;

  return query
  with days as (
    select v_first + g.i as d
    from generate_series(0, (v_next - v_first) - 1) as g(i)
  ),
  sel as (
    select s.day, count(distinct s.employee_id) as n
    from public.selections s
    join app.counted_selection_keys(v_first, v_next - 1, p_firm_id => p_firm_id) k
      on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
         and k.category_id = s.category_id and k.dish_id = s.dish_id
    where s.firm_id = p_firm_id and s.day >= v_first and s.day < v_next
    group by s.day
  )
  select
    days.d,
    coalesce(sel.n, 0),
    now() >= public.selection_deadline(p_firm_id, days.d),
    v_active,
    greatest(v_active - coalesce(sel.n, 0), 0),
    public.selection_deadline(p_firm_id, days.d)
  from days
  left join sel on sel.day = days.d
  where public.is_service_day(days.d)
  order by 1;
end;
$$;

create or replace function public.print_firms(p_day date)
returns table (
  delivery_order bigint,
  firm_id uuid,
  name text,
  slug text,
  delivery_time time,
  deadline timestamptz,
  is_closed boolean,
  boxes bigint,
  active_employees bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  with per_firm as (
    select s.firm_id, count(distinct s.employee_id) as n
    from public.selections s
    join app.counted_selection_keys(p_day, p_day) k
      on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
         and k.category_id = s.category_id and k.dish_id = s.dish_id
    where s.day = p_day
    group by s.firm_id
  )
  select
    row_number() over (order by f.delivery_time nulls last, f.name collate "tr-x-icu", f.id),
    f.id, f.name, f.slug, f.delivery_time,
    public.selection_deadline(f.id, p_day),
    now() >= public.selection_deadline(f.id, p_day),
    coalesce(pf.n, 0),
    (select count(*) from public.employees e where e.firm_id = f.id and e.is_active)
  from public.firms f
  left join per_firm pf on pf.firm_id = f.id
  where f.is_active
  order by 1;
end;
$$;

create or replace function public.print_portions(p_day date, p_firm_ids uuid[] default null)
returns table (
  category_id smallint,
  category_key text,
  category_sort smallint,
  dish_id uuid,
  dish_name_i18n jsonb,
  allergens text[],
  firm_id uuid,
  portions bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  select c.id, c.key, c.sort, d.id, d.name_i18n, d.allergens, s.firm_id, count(*)
  from public.selections s
  join app.counted_selection_keys(p_day, p_day) k
    on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
       and k.category_id = s.category_id and k.dish_id = s.dish_id
  join public.categories c on c.id = s.category_id
  join public.dishes d on d.id = s.dish_id
  join public.firms f on f.id = s.firm_id and f.is_active
  where s.day = p_day
    and (p_firm_ids is null or s.firm_id = any (p_firm_ids))
  group by c.id, c.key, c.sort, d.id, d.name_i18n, d.allergens, s.firm_id
  order by c.sort, d.id, s.firm_id;
end;
$$;

create or replace function public.print_selections(p_day date, p_firm_ids uuid[] default null)
returns table (
  delivery_order bigint,
  firm_id uuid,
  firm_name text,
  firm_seq bigint,
  firm_total bigint,
  employee_id uuid,
  last_name text,
  first_name text,
  picks jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  with fs as (
    select pf.delivery_order, pf.firm_id, pf.name
    from public.print_firms(p_day) pf
    where p_firm_ids is null or pf.firm_id = any (p_firm_ids)
  ),
  per_emp as (
    select s.employee_id, s.firm_id,
           jsonb_object_agg(c.key, jsonb_build_object('dish_id', d.id, 'name_i18n', d.name_i18n)) as picks
    from public.selections s
    join app.counted_selection_keys(p_day, p_day) k
      on k.package_id = s.package_id and k.firm_id = s.firm_id and k.day = s.day
         and k.category_id = s.category_id and k.dish_id = s.dish_id
    join public.categories c on c.id = s.category_id
    join public.dishes d on d.id = s.dish_id
    where s.day = p_day
    group by s.employee_id, s.firm_id
  )
  select
    fs.delivery_order, fs.firm_id, fs.name,
    row_number() over (partition by fs.firm_id
                       order by e.last_name collate "tr-x-icu", e.first_name collate "tr-x-icu", e.id),
    count(*) over (partition by fs.firm_id),
    e.id, e.last_name, e.first_name, pe.picks
  from per_emp pe
  join fs on fs.firm_id = pe.firm_id
  join public.employees e on e.id = pe.employee_id
  order by fs.delivery_order, 4;
end;
$$;

-- Counts by the package the selection was chosen from (a firm that changed packages keeps its old choices there).
create or replace function public.dish_future_usage(p_dish_id uuid)
returns table (
  day date,
  package_id uuid,
  package_name_i18n jsonb,
  published boolean,
  locked boolean,
  selections bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can see dish usage' using errcode = '42501';
  end if;
  return query
  select mi.day, wm.package_id, p.name_i18n,
         wm.status = 'published',
         wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day),
         (select count(*) from public.selections s
          where s.dish_id = p_dish_id and s.day = mi.day and s.package_id = wm.package_id)
  from public.menu_items mi
  join public.weekly_menus wm on wm.id = mi.weekly_menu_id
  join public.packages p on p.id = wm.package_id
  where mi.dish_id = p_dish_id and mi.day >= app.tenant_today()
  order by mi.day, p.id;
end;
$$;

-- Same contract as #80. Removing the dish from upcoming menus deletes their unlocked menu items; the menu_items
-- triggers remove the open selections of published days with a notice (b), and a draft day keeps them until the
-- week is published again (c). removed_selections is what those triggers removed for this dish.
create or replace function public.deactivate_dish(p_dish_id uuid, p_remove_from_menus boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := app.tenant_today();
  v_items integer := 0;
  v_selections integer := 0;
  v_locked integer;
  v_before integer;
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can deactivate dishes' using errcode = '42501';
  end if;
  update public.dishes set is_active = false where id = p_dish_id;
  if not found then
    raise exception 'Dish not found' using errcode = 'P0001', hint = 'not_found';
  end if;

  select count(*) into v_locked
  from public.menu_items mi
  join public.weekly_menus wm on wm.id = mi.weekly_menu_id
  where mi.dish_id = p_dish_id and mi.day >= v_today
    and wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day);

  if p_remove_from_menus then
    select count(*) into v_before from public.selections where dish_id = p_dish_id and day >= v_today;

    delete from public.menu_items mi
    using public.weekly_menus wm
    where wm.id = mi.weekly_menu_id and mi.dish_id = p_dish_id and mi.day >= v_today
      and not (wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day));
    get diagnostics v_items = row_count;

    select v_before - count(*) into v_selections from public.selections where dish_id = p_dish_id and day >= v_today;
  end if;

  return jsonb_build_object(
    'removed_items', v_items, 'removed_selections', v_selections, 'kept_locked', v_locked
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Employee API
-- ---------------------------------------------------------------------------

-- Returns per day:
--   selections          the employee's choices that count (on the published menu, service day); a choice in a
--                       week that went back to draft or on a closed day is kept but not returned
--   removed_selections  choices an admin's menu change removed while the day was still open:
--                       [{category_id, dish: {id, name_i18n}, removed_at}], until the employee chooses again in that
--                       category or clears it, or the day's cutoff passes
create or replace function public.employee_week(p_token text, p_week_start date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_week date := date_trunc('week', coalesce(p_week_start, current_date))::date;
begin
  select * into v_s from app.session(p_token);
  if v_s.employee_id is null then
    return jsonb_build_object('ok', false, 'error', 'session_invalid');
  end if;

  return (
    with counted as (
      select * from app.counted_selection_keys(v_week, v_week + 6, p_employee_id => v_s.employee_id)
    )
    select jsonb_build_object(
      'ok', true,
      'week_start', v_week,
      'categories', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id, 'key', c.key, 'name_i18n', c.name_i18n,
          'option_count', pr.option_count, 'pick_count', pr.pick_count
        ) order by c.sort, c.id)
        from public.package_rules pr
        join public.categories c on c.id = pr.category_id
        where pr.package_id = v_s.package_id
      ), '[]'),
      'days', (
        select jsonb_agg(jsonb_build_object(
          'day', d.day,
          'is_open', public.is_service_day(d.day),
          'deadline', public.selection_deadline(v_s.firm_id, d.day),
          'items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'category_id', mi.category_id,
              'dish', jsonb_build_object(
                'id', di.id, 'name_i18n', di.name_i18n, 'description_i18n', di.description_i18n,
                'image_path', di.image_path, 'tags', di.tags, 'allergens', di.allergens
              )
            ) order by mi.category_id, mi.sort, di.id)
            from public.weekly_menus wm
            join public.menu_items mi on mi.weekly_menu_id = wm.id
            join public.dishes di on di.id = mi.dish_id
            where wm.package_id = v_s.package_id
              and wm.week_start = v_week
              and wm.status = 'published'
              and mi.day = d.day
          ), '[]'),
          'selections', coalesce((
            select jsonb_agg(jsonb_build_object('category_id', se.category_id, 'dish_id', se.dish_id)
              order by se.category_id)
            from public.selections se
            join counted k
              on k.package_id = se.package_id and k.firm_id = se.firm_id and k.day = se.day
             and k.category_id = se.category_id and k.dish_id = se.dish_id
            where se.employee_id = v_s.employee_id and se.day = d.day
          ), '[]'),
          'removed_selections', coalesce((
            select jsonb_agg(jsonb_build_object(
              'category_id', n.category_id,
              'dish', jsonb_build_object('id', di.id, 'name_i18n', di.name_i18n),
              'removed_at', n.created_at
            ) order by n.category_id)
            from app.selection_notices n
            join public.dishes di on di.id = n.dish_id
            where n.employee_id = v_s.employee_id
              and n.day = d.day
              and now() < public.selection_deadline(v_s.firm_id, d.day)
              and not exists (
                select 1 from public.selections se
                where se.employee_id = n.employee_id and se.day = n.day and se.category_id = n.category_id
              )
          ), '[]')
        ) order by d.day)
        from generate_series(0, 6) as g(i)
        cross join lateral (select v_week + g.i as day) d
      )
    )
  );
end;
$$;

-- Same contract as #7; a successful call also answers the notice of that day and category (choosing again, or
-- clearing the category with p_dish_id null, dismisses it).
create or replace function public.employee_select(p_token text, p_day date, p_category_id smallint, p_dish_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_hint text;
begin
  select * into v_s from app.session(p_token);
  if v_s.employee_id is null then
    return jsonb_build_object('ok', false, 'error', 'session_invalid');
  end if;
  if p_day is null or p_category_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  -- The maintenance bypass never applies on this path.
  perform set_config('app.bypass_selection_rules', 'off', true);

  if p_dish_id is null then
    if now() >= public.selection_deadline(v_s.firm_id, p_day) then
      return jsonb_build_object('ok', false, 'error', 'cutoff_passed');
    end if;
    delete from public.selections
    where employee_id = v_s.employee_id and day = p_day and category_id = p_category_id;
  else
    begin
      insert into public.selections (employee_id, firm_id, day, category_id, dish_id)
      values (v_s.employee_id, v_s.firm_id, p_day, p_category_id, p_dish_id)
      on conflict (employee_id, day, category_id)
      do update set dish_id = excluded.dish_id, updated_at = now();
    exception
      when sqlstate 'P0001' then
        get stacked diagnostics v_hint = pg_exception_hint;
        return jsonb_build_object('ok', false, 'error', coalesce(nullif(v_hint, ''), 'invalid'));
      when foreign_key_violation then
        return jsonb_build_object('ok', false, 'error', 'not_on_menu');
    end;
  end if;

  delete from app.selection_notices
  where employee_id = v_s.employee_id and day = p_day and category_id = p_category_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Previews: affected counts before an admin action (decision 5). Read-only.
-- ---------------------------------------------------------------------------

-- Open selections that deactivating this employee, or moving them to another firm, would remove. Catering admin:
-- any employee. Firm admin: employees of their firms; any other employee counts 0, so the call reveals nothing.
create function public.employee_selection_impact(p_employee_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := coalesce(app.is_catering_admin(), false);
  v_firms uuid[] := app.firm_ids();
begin
  if not (v_admin or cardinality(v_firms) > 0) then
    raise exception 'Only a catering admin or a firm admin can preview this change' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.employees e
    where e.id = p_employee_id and (v_admin or e.firm_id = any (v_firms))
  ) then
    return 0;
  end if;
  return (select count(*) from app.open_selections(p_employee_id => p_employee_id));
end;
$$;

-- Open selections that deactivating this firm, or changing its package, would remove.
create function public.firm_selection_impact(p_firm_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can preview this change' using errcode = '42501';
  end if;
  return (select count(*) from app.open_selections(p_firm_id => p_firm_id));
end;
$$;

-- Open selections that removing this menu item, or moving it to another day, would remove. 0 for a draft week
-- (its selections are kept until it is published).
create function public.menu_item_selection_impact(p_menu_item_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can preview this change' using errcode = '42501';
  end if;
  return (
    select count(*)
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id and wm.status = 'published'
    cross join lateral app.open_selections(p_package_id => wm.package_id, p_from => mi.day, p_to => mi.day) o
    where mi.id = p_menu_item_id
      and o.category_id = mi.category_id and o.dish_id = mi.dish_id
  );
end;
$$;

-- For a week's status change:
--   on_menu   selections whose dish is on this week's menu, on service days: they stop counting when the week
--             goes back to draft, and count again when it is published, except the firm days missed while the week
--             was a draft (c)
--   off_menu  open selections whose dish is no longer on the menu: publishing removes them with a notice
create function public.weekly_menu_selection_impact(p_weekly_menu_id uuid)
returns table (on_menu integer, off_menu integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can preview this change' using errcode = '42501';
  end if;
  return query
  with w as (
    select wm.id, wm.package_id, wm.week_start, wm.status, wm.unpublished_at
    from public.weekly_menus wm
    where wm.id = p_weekly_menu_id
  ),
  service_days as materialized (
    select w.week_start + g.i as day
    from w cross join generate_series(0, 6) as g(i)
    where public.is_service_day(w.week_start + g.i)
  ),
  -- Firm days that do not count (again): recorded when the week was republished, or, for a week that is a draft
  -- now, those whose cutoff has passed since it went back to draft. The deadline is computed once per firm and day
  -- (review of #178, D7).
  firm_days as materialized (
    select fd.firm_id, fd.day,
           case
             when w.status = 'published' then exists (
               select 1 from app.weekly_menu_missed_days md
               where md.weekly_menu_id = w.id and md.firm_id = fd.firm_id and md.day = fd.day)
             when w.unpublished_at is null then false
             else app.cutoff_passed_while_draft(public.selection_deadline(fd.firm_id, fd.day), w.unpublished_at, null)
           end as missed
    from w
    cross join lateral (
      select distinct s.firm_id, s.day
      from public.selections s
      join service_days sd on sd.day = s.day
      where s.package_id = w.package_id and s.day between w.week_start and w.week_start + 6
    ) fd
  ),
  listed as (
    select count(*) as n
    from w
    join public.selections s on s.package_id = w.package_id and s.day between w.week_start and w.week_start + 6
    join firm_days fd on fd.firm_id = s.firm_id and fd.day = s.day and not fd.missed
    where exists (
      select 1 from public.menu_items mi
      where mi.weekly_menu_id = w.id
        and mi.day = s.day and mi.category_id = s.category_id and mi.dish_id = s.dish_id
    )
  ),
  unlisted as (
    -- The same rows app.open_selections_off_menu removes once this week's items are the published menu.
    select count(*) as n
    from w
    cross join lateral app.open_selections(p_package_id => w.package_id, p_from => w.week_start, p_to => w.week_start + 6) o
    where not exists (
      select 1 from public.menu_items mi
      where mi.weekly_menu_id = w.id
        and mi.day = o.day and mi.category_id = o.category_id and mi.dish_id = o.dish_id
    )
  )
  select (select n from listed)::integer, (select n from unlisted)::integer;
end;
$$;

-- Selections that closing this day stops counting (and reopening counts again).
create function public.service_day_selection_impact(p_day date)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Only a catering admin can preview this change' using errcode = '42501';
  end if;
  return (
    select count(*)
    from public.selections s
    where s.day = p_day
      and exists (
        select 1
        from public.menu_items mi
        join public.weekly_menus wm on wm.id = mi.weekly_menu_id
        where wm.package_id = s.package_id and wm.status = 'published'
          and mi.day = s.day and mi.category_id = s.category_id and mi.dish_id = s.dish_id
      )
  );
end;
$$;

revoke execute on function
  public.employee_selection_impact(uuid),
  public.firm_selection_impact(uuid),
  public.menu_item_selection_impact(uuid),
  public.weekly_menu_selection_impact(uuid),
  public.service_day_selection_impact(date)
from public, anon;
grant execute on function
  public.employee_selection_impact(uuid),
  public.firm_selection_impact(uuid),
  public.menu_item_selection_impact(uuid),
  public.weekly_menu_selection_impact(uuid),
  public.service_day_selection_impact(date)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- (f) A day's open/closed state locks at its first cutoff
-- ---------------------------------------------------------------------------

-- The day's first cutoff: the earlier of the tenant default cutoff and the earliest cutoff of an active firm or of a
-- firm with selections that day, the same moment menu_edit_deadline uses, across all packages. From then on the
-- kitchen has a list for that day.
create function app.service_day_lock_time(p_day date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select least(
    (p_day + ts.default_cutoff_time) at time zone ts.timezone,
    (select min(public.selection_deadline(f.id, p_day)) from public.firms f where f.is_active),
    (
      select min(public.selection_deadline(x.firm_id, p_day))
      from (select distinct s.firm_id from public.selections s where s.day = p_day) x
    )
  )
  from public.tenant_settings ts
  where ts.id;
$$;

-- Days whose lock was recorded before a change that could have moved their first cutoff later (review of #178, D5).
-- Only today can be in it (past days are locked by date, later days have not reached their cutoff); the nightly
-- purge drops past rows.
create table app.service_day_locks (
  day date primary key,
  locked_at timestamptz not null default now()
);
alter table app.service_day_locks enable row level security;
revoke all on app.service_day_locks from public, anon, authenticated;

-- Whether a day's open/closed state is locked by its first cutoff: the cutoff has passed, or the lock was recorded.
-- Security definer: the past-day trigger runs as the caller, who cannot read firms of other admins' scope or the
-- recorded locks. Returns a boolean only.
create function app.service_day_locked(p_day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select now() >= app.service_day_lock_time(p_day)
      or exists (select 1 from app.service_day_locks l where l.day = p_day);
$$;

-- Records today's lock if today's first cutoff has passed. Runs in BEFORE triggers on the settings that move the
-- first cutoff (a firm's cutoff, activity or deletion; the tenant's default cutoff or time zone), so it still sees
-- the values in force: a later cutoff, a deactivated or deleted firm then cannot reopen a day whose list the
-- kitchen already has. Calling it can never lock a day early.
create function app.record_today_service_day_lock()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into app.service_day_locks (day)
  select t.today
  from (select app.tenant_today() as today) t
  where now() >= app.service_day_lock_time(t.today)
  on conflict (day) do nothing;
$$;

-- Security invoker, so app.past_day_bypassed sees the caller: maintenance with the bypass changes settings without
-- recording a lock.
create function app.record_service_day_lock_before_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.past_day_bypassed() then
    perform app.record_today_service_day_lock();
  end if;
  return coalesce(new, old);
end;
$$;

create trigger firms_record_service_day_lock
  before update of cutoff_time, is_active on public.firms
  for each row
  when (old.cutoff_time is distinct from new.cutoff_time or old.is_active is distinct from new.is_active)
  execute function app.record_service_day_lock_before_change();

-- Deleting a firm (possible while it has no selections) can remove the earliest cutoff too (review of #178, D11).
create trigger firms_record_service_day_lock_on_delete
  before delete on public.firms
  for each row
  execute function app.record_service_day_lock_before_change();

create trigger tenant_settings_record_service_day_lock
  before update of default_cutoff_time, timezone on public.tenant_settings
  for each row
  when (old.default_cutoff_time is distinct from new.default_cutoff_time or old.timezone is distinct from new.timezone)
  execute function app.record_service_day_lock_before_change();

revoke execute on function app.service_day_lock_time(date) from public, anon, authenticated;
revoke execute on function app.service_day_locked(date) from public, anon;
grant execute on function app.service_day_locked(date) to authenticated, service_role;
revoke execute on function app.record_today_service_day_lock() from public, anon;
grant execute on function app.record_today_service_day_lock() to authenticated, service_role;
revoke execute on function app.record_service_day_lock_before_change() from public, anon, authenticated;

-- (D2) The menu lock also counts the firms that have selections of the package that day: as in migration
-- weekly_menu_planning (#14), plus that term. A firm that moved to another package or was deactivated after its
-- cutoff keeps the day locked, so its final selections keep their menu.
create or replace function public.menu_edit_deadline(p_package_id uuid, p_day date)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    (p_day + ts.default_cutoff_time) at time zone ts.timezone,
    (
      select min(public.selection_deadline(f.id, p_day))
      from public.firms f
      where f.package_id = p_package_id and f.is_active
    ),
    (
      select min(public.selection_deadline(x.firm_id, p_day))
      from (
        select distinct s.firm_id from public.selections s where s.package_id = p_package_id and s.day = p_day
      ) x
    )
  )
  from public.tenant_settings ts
  where ts.id;
$$;

-- As in migration past_day_lock (#100), plus: today, once its first cutoff has passed, is locked like a past day
-- (hint day_locked). A past day keeps hint past_day. Only the note can change; maintenance bypass unchanged.
-- Security invoker, so app.past_day_bypassed sees the caller. Messages are now English.
create or replace function public.enforce_past_day_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today date;
  v_day date;
begin
  if app.past_day_bypassed() then
    return coalesce(new, old);
  end if;

  -- A note-only change is allowed on any day.
  if tg_op = 'UPDATE' and new.day = old.day and new.is_open = old.is_open then
    return new;
  end if;

  v_today := (now() at time zone (select timezone from public.tenant_settings where id))::date;
  if v_today is null then
    -- The lock must not open if the time zone cannot be read.
    raise exception 'The tenant settings could not be read' using errcode = 'P0001';
  end if;

  -- PG 11+: OLD is null on INSERT and NEW is null on DELETE. An update checks both the old and the new day.
  foreach v_day in array array_remove(array[
    case when tg_op <> 'INSERT' then old.day end,
    case when tg_op <> 'DELETE' then new.day end
  ], null) loop
    if v_day < v_today then
      raise exception 'The service state of a past day cannot change' using errcode = 'P0001', hint = 'past_day';
    end if;
    if app.service_day_locked(v_day) then
      raise exception 'The day''s first cutoff has passed; its service state cannot change'
        using errcode = 'P0001', hint = 'day_locked';
    end if;
  end loop;

  return coalesce(new, old);
end;
$$;

-- As in migration past_day_lock (#100), plus: when today's first cutoff has passed, today is frozen like the past
-- days (its state under the old default workdays is kept as a service_days row).
create or replace function app.freeze_past_service_days()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone new.timezone)::date;
  v_first date;
  v_from date;
  v_to date;
  v_prev text;
begin
  v_first := least(
    (select min(week_start) from public.weekly_menus),
    (select min(day) from public.selections)
  );
  if v_first is null then
    return null;
  end if;
  v_from := greatest(
    date_trunc('month', v_first)::date,
    (v_today - make_interval(months => new.selection_retention_months))::date
  );
  v_to := case when app.service_day_locked(v_today) then v_today else v_today - 1 end;
  if v_from > v_to then
    return null;
  end if;

  v_prev := current_setting('app.bypass_past_day', true);
  perform set_config('app.bypass_past_day', 'on', true);

  insert into public.service_days (day, is_open)
  select g.d, extract(isodow from g.d)::smallint = any (old.default_workdays)
  from generate_series(v_from, v_to, interval '1 day') as s(t)
  cross join lateral (select s.t::date as d) as g
  where (extract(isodow from g.d)::smallint = any (old.default_workdays))
     <> (extract(isodow from g.d)::smallint = any (new.default_workdays))
  on conflict (day) do nothing;

  perform set_config('app.bypass_past_day', coalesce(v_prev, ''), true);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Nightly purge (#10): also drops notices of past days
-- ---------------------------------------------------------------------------
create or replace function app.purge_old_data()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempts bigint;
  v_sessions bigint;
  v_selections bigint;
  v_notices bigint;
  v_months smallint;
begin
  delete from public.login_attempts where created_at < now() - interval '90 days';
  get diagnostics v_attempts = row_count;

  delete from app.employee_sessions where expires_at < now() - interval '1 day';
  get diagnostics v_sessions = row_count;

  select selection_retention_months into v_months from public.tenant_settings where id;
  delete from public.selections
  where day < app.tenant_today() - make_interval(months => v_months);
  get diagnostics v_selections = row_count;

  delete from app.selection_notices where day < app.tenant_today();
  get diagnostics v_notices = row_count;

  delete from app.service_day_locks where day < app.tenant_today();

  return jsonb_build_object(
    'login_attempts', v_attempts, 'employee_sessions', v_sessions, 'selections', v_selections,
    'selection_notices', v_notices
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- One-off clean-up of rows made before this migration (review of #178, D1)
-- ---------------------------------------------------------------------------

-- Open selections that the triggers above would already have removed: (a) the employee or the firm is inactive, or
-- the employee has moved to another firm (no notice); (e) chosen under a package the firm no longer has (notice);
-- (b) the dish is not on the published week of its package, or the package has no week for that day at all (a
-- published week deleted before #151) (notice). A draft week keeps its selections (c). Kept as a function so pgTAP
-- can run it on its own fixtures. Returns how many rows it removed.
create function app.remove_stale_open_selections()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_removed integer;
begin
  v_removed := app.remove_selections(array(
    select o.id
    from app.open_selections() o
    join public.employees e on e.id = o.employee_id
    join public.firms f on f.id = o.firm_id
    where not e.is_active or not f.is_active or e.firm_id <> o.firm_id
  ), false);

  v_removed := v_removed + app.remove_selections(array(
    select o.id
    from app.open_selections() o
    join public.firms f on f.id = o.firm_id
    where o.package_id <> f.package_id
  ), true);

  v_removed := v_removed + app.remove_selections(array(
    select o.id
    from app.open_selections() o
    join public.weekly_menus wm
      on wm.package_id = o.package_id and wm.status = 'published'
     and o.day between wm.week_start and wm.week_start + 6
    where not exists (
      select 1 from public.menu_items mi
      where mi.weekly_menu_id = wm.id
        and mi.day = o.day and mi.category_id = o.category_id and mi.dish_id = o.dish_id
    )
  ), true);

  v_removed := v_removed + app.remove_selections(array(
    select o.id
    from app.open_selections() o
    where not exists (
      select 1 from public.weekly_menus wm
      where wm.package_id = o.package_id and o.day between wm.week_start and wm.week_start + 6
    )
  ), true);
  return v_removed;
end;
$$;
revoke execute on function app.remove_stale_open_selections() from public, anon, authenticated;

do $$
declare
  v_removed integer := app.remove_stale_open_selections();
begin
  raise notice 'selection_basis_changes: removed % stale open selection(s)', v_removed;
end;
$$;
