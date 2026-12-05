-- #151 Backfill of selections.package_id for rows made before the column existed (review of #178, D1): the package
-- comes from the firm's package history at the time of the choice, final rows that match no published menu keep
-- counting (legacy marker), no other package is guessed, and open rows the new rules would have removed are cleaned
-- up once (with a notice where the employee can choose again).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

update public.tenant_settings
set timezone = 'Europe/Istanbul', default_cutoff_time = '23:59:59.999999', default_workdays = '{1,2,3,4,5}'
where id;

create temp table k as
select (select id from public.categories where key = 'main') as c_main;
grant select on k to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000bfa1', 'admin-bf@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-00000000bfa1', 'catering_admin');

-- Packages: bf01 (deleted below), bf03 and bf04 (kept).
insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-0000000bf001', '{"tr":"A"}'),
  ('00000000-0000-0000-0000-0000000bf003', '{"tr":"C"}'),
  ('00000000-0000-0000-0000-0000000bf004', '{"tr":"D"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-0000000bfd01', (select c_main from k), '{"tr":"X"}'),
  ('00000000-0000-0000-0000-0000000bfd02', (select c_main from k), '{"tr":"Y"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-0000000bff01', 'F1', 'test-bf-1', '00000000-0000-0000-0000-0000000bf001', 10),
  ('00000000-0000-0000-0000-0000000bff02', 'F2', 'test-bf-2', '00000000-0000-0000-0000-0000000bf003', 10),
  ('00000000-0000-0000-0000-0000000bff03', 'F3', 'test-bf-3', '00000000-0000-0000-0000-0000000bf004', 10),
  ('00000000-0000-0000-0000-0000000bff04', 'F4', 'test-bf-4', '00000000-0000-0000-0000-0000000bf003', 10);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-0000000bfe01', '00000000-0000-0000-0000-0000000bff01', 'A', 'Bir', '2001'),
  ('00000000-0000-0000-0000-0000000bfe02', '00000000-0000-0000-0000-0000000bff02', 'B', 'Iki', '2002'),
  ('00000000-0000-0000-0000-0000000bfe03', '00000000-0000-0000-0000-0000000bff03', 'C', 'Uc', '2003'),
  ('00000000-0000-0000-0000-0000000bfe04', '00000000-0000-0000-0000-0000000bff04', 'D', 'Dort', '2004'),
  ('00000000-0000-0000-0000-0000000bfe05', '00000000-0000-0000-0000-0000000bff04', 'E', 'Bes', '2005'),
  ('00000000-0000-0000-0000-0000000bfe06', '00000000-0000-0000-0000-0000000bff04', 'F', 'Alti', '2006');

-- F3 was on bf03 until 10 November 2020, then moved to bf04 (history as firms_audit writes it).
insert into public.settings_audit (at, actor, table_name, row_key, action, changes) values
  ('2020-11-10 09:00+03', null, 'firms', '00000000-0000-0000-0000-0000000bff03', 'update',
   '{"package_id": {"old": "00000000-0000-0000-0000-0000000bf003", "new": "00000000-0000-0000-0000-0000000bf004"}}');

-- Published menus: bf01 and bf03 on Monday 2 November 2020 (X only), bf04 on Monday 16 November 2020 (X), bf03 in
-- May 2094 (X on Monday 3 May; a draft week on 10 May).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000bfb01', '00000000-0000-0000-0000-0000000bf001', '2020-11-02', 'published'),
  ('00000000-0000-0000-0000-0000000bfb03', '00000000-0000-0000-0000-0000000bf003', '2020-11-02', 'published'),
  ('00000000-0000-0000-0000-0000000bfb04', '00000000-0000-0000-0000-0000000bf004', '2020-11-16', 'published'),
  ('00000000-0000-0000-0000-0000000bfb05', '00000000-0000-0000-0000-0000000bf003', '2094-05-03', 'published'),
  ('00000000-0000-0000-0000-0000000bfb06', '00000000-0000-0000-0000-0000000bf003', '2094-05-10', 'draft');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000bfb01', '2020-11-02', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01'),
  ('00000000-0000-0000-0000-0000000bfb03', '2020-11-02', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01'),
  ('00000000-0000-0000-0000-0000000bfb04', '2020-11-16', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01'),
  ('00000000-0000-0000-0000-0000000bfb05', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01'),
  ('00000000-0000-0000-0000-0000000bfb06', '2094-05-11', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01');
reset app.bypass_menu_lock;

-- Rows as they were before the column existed: package_id is set below from the backfill, so the triggers are off.
alter table public.selections disable trigger selections_validate;
alter table public.selections disable trigger selections_touch;
insert into public.selections (id, employee_id, firm_id, day, category_id, dish_id, package_id, updated_at) values
  -- F1 chose X on 2 November under bf01 (the report's reproduction; F1 moves to bf04 and bf01 is deleted below)
  ('00000000-0000-0000-0000-0000000bf501', '00000000-0000-0000-0000-0000000bfe01', '00000000-0000-0000-0000-0000000bff01',
   '2020-11-02', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), '2020-10-30 10:00+03'),
  -- F2 chose Y, which was removed from bf03's published day before #151
  ('00000000-0000-0000-0000-0000000bf502', '00000000-0000-0000-0000-0000000bfe02', '00000000-0000-0000-0000-0000000bff02',
   '2020-11-02', (select c_main from k), '00000000-0000-0000-0000-0000000bfd02', app.legacy_package_id(), '2020-10-30 10:00+03'),
  -- F3 chose X on 2 November (under bf03) and on 16 November (under bf04)
  ('00000000-0000-0000-0000-0000000bf503', '00000000-0000-0000-0000-0000000bfe03', '00000000-0000-0000-0000-0000000bff03',
   '2020-11-02', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), '2020-10-30 10:00+03'),
  ('00000000-0000-0000-0000-0000000bf504', '00000000-0000-0000-0000-0000000bfe03', '00000000-0000-0000-0000-0000000bff03',
   '2020-11-16', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), '2020-11-13 10:00+03'),
  -- Open rows of F4 (on bf03 now): e04 on the published 3 May, e05 on the draft 10 May week, e06 (deactivated below)
  ('00000000-0000-0000-0000-0000000bf505', '00000000-0000-0000-0000-0000000bfe04', '00000000-0000-0000-0000-0000000bff04',
   '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000bf506', '00000000-0000-0000-0000-0000000bfe05', '00000000-0000-0000-0000-0000000bff04',
   '2094-05-11', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000bf507', '00000000-0000-0000-0000-0000000bfe06', '00000000-0000-0000-0000-0000000bff04',
   '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), now() - interval '1 day'),
  -- e04 also chose Y on 4 May, which is not on bf03's published week
  ('00000000-0000-0000-0000-0000000bf508', '00000000-0000-0000-0000-0000000bfe04', '00000000-0000-0000-0000-0000000bff04',
   '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-0000000bfd02', app.legacy_package_id(), now() - interval '1 day'),
  -- e05 chose X on 17 May, whose published week was deleted before #151 (bf03 has no week there)
  ('00000000-0000-0000-0000-0000000bf509', '00000000-0000-0000-0000-0000000bfe05', '00000000-0000-0000-0000-0000000bff04',
   '2094-05-17', (select c_main from k), '00000000-0000-0000-0000-0000000bfd01', app.legacy_package_id(), now() - interval '1 day');

-- Reproduction: F1 moves to bf04 (audited by firms_audit, now), then bf01 is deleted.
update public.firms set package_id = '00000000-0000-0000-0000-0000000bf004' where id = '00000000-0000-0000-0000-0000000bff01';
delete from public.packages where id = '00000000-0000-0000-0000-0000000bf001';

-- The backfill, as the migration runs it.
update public.selections s
set package_id = app.backfill_selection_package(s.firm_id, s.day, s.category_id, s.dish_id, s.updated_at)
where s.id::text like '00000000-0000-0000-0000-0000000bf5%';
alter table public.selections enable trigger selections_validate;
alter table public.selections enable trigger selections_touch;

select results_eq(
  $$select id::text, package_id::text from public.selections
    where id::text like '00000000-0000-0000-0000-0000000bf5%' order by id$$,
  $$values
    ('00000000-0000-0000-0000-0000000bf501', '00000000-0000-0000-0000-0000000bf001'),
    ('00000000-0000-0000-0000-0000000bf502', '00000000-0000-0000-0000-000000000000'),
    ('00000000-0000-0000-0000-0000000bf503', '00000000-0000-0000-0000-0000000bf003'),
    ('00000000-0000-0000-0000-0000000bf504', '00000000-0000-0000-0000-0000000bf004'),
    ('00000000-0000-0000-0000-0000000bf505', '00000000-0000-0000-0000-0000000bf003'),
    ('00000000-0000-0000-0000-0000000bf506', '00000000-0000-0000-0000-0000000bf003'),
    ('00000000-0000-0000-0000-0000000bf507', '00000000-0000-0000-0000-0000000bf003'),
    ('00000000-0000-0000-0000-0000000bf508', '00000000-0000-0000-0000-0000000bf003'),
    ('00000000-0000-0000-0000-0000000bf509', '00000000-0000-0000-0000-0000000bf003')$$,
  'each row gets the package of its firm at the time of the choice, or the legacy marker');
select is(app.firm_package_at('00000000-0000-0000-0000-0000000bff03', '2020-11-10 09:00+03'),
  '00000000-0000-0000-0000-0000000bf004'::uuid, 'a change at the very moment counts as made');
select is(app.firm_package_at('00000000-0000-0000-0000-0000000bff02', '2020-11-02'),
  '00000000-0000-0000-0000-0000000bf003'::uuid, 'without history the firm''s current package is used');
select throws_ok(
  $$insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-000000000000', '{"tr":"x"}')$$,
  '23514', null, 'no package can take the legacy id');

-- Past days keep counting as before the migration.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000bfa1","role":"authenticated"}';
select is(
  (select selected_employees::int from public.monthly_reconciliation('00000000-0000-0000-0000-0000000bff01', '2020-11-01')
   where day = '2020-11-02'),
  1, 'reproduction: a firm that moved package before its old package was deleted keeps its past day');
select is(
  (select selected_employees::int from public.monthly_reconciliation('00000000-0000-0000-0000-0000000bff02', '2020-11-01')
   where day = '2020-11-02'),
  1, 'a final choice whose dish had left the published day keeps counting (legacy marker)');
select results_eq(
  $$select r.day, r.selected_employees::int
    from public.monthly_reconciliation('00000000-0000-0000-0000-0000000bff03', '2020-11-01') r
    where r.day in ('2020-11-02', '2020-11-16') order by 1$$,
  $$values ('2020-11-02'::date, 1), ('2020-11-16'::date, 1)$$,
  'a firm that changed package counts under the package of each day');
select results_eq(
  $$select portions::int from public.daily_portions('2020-11-02') where dish_id = '00000000-0000-0000-0000-0000000bfd02'$$,
  $$values (1)$$, 'the kitchen list of a past day is unchanged');
reset role;

-- One-off clean-up of open rows. F4 moves to bf04 and e06 is deactivated first; the triggers already remove what
-- they cover, so the clean-up is shown on rows those triggers did not see: the firm's package and the employee's
-- activity are changed with the triggers off, as data from before this migration would be.
alter table public.firms disable trigger firms_remove_open_selections;
update public.firms set package_id = '00000000-0000-0000-0000-0000000bf004' where id = '00000000-0000-0000-0000-0000000bff04';
alter table public.firms enable trigger firms_remove_open_selections;
select is(
  (select count(*)::int from public.selections where firm_id = '00000000-0000-0000-0000-0000000bff04'), 5,
  'precondition: the stale open rows are there');
-- Back to bf03 for the (a) and (b) cases; (e) is shown with F4 on bf04 after them.
alter table public.firms disable trigger firms_remove_open_selections;
update public.firms set package_id = '00000000-0000-0000-0000-0000000bf003' where id = '00000000-0000-0000-0000-0000000bff04';
alter table public.firms enable trigger firms_remove_open_selections;
alter table public.employees disable trigger employees_remove_open_selections;
update public.employees set is_active = false where id = '00000000-0000-0000-0000-0000000bfe06';
alter table public.employees enable trigger employees_remove_open_selections;

select is(app.remove_stale_open_selections(), 3,
  'the clean-up removes the inactive employee''s row, the off-menu row and the row of a package with no week');
select results_eq(
  $$select id::text from public.selections where firm_id = '00000000-0000-0000-0000-0000000bff04' order by id$$,
  $$values ('00000000-0000-0000-0000-0000000bf505'), ('00000000-0000-0000-0000-0000000bf506')$$,
  'the chosen dish on the published menu and the draft week''s row are kept');
select results_eq(
  $$select employee_id::text, day from app.selection_notices
    where employee_id::text like '00000000-0000-0000-0000-0000000bfe%' order by 1, 2$$,
  $$values ('00000000-0000-0000-0000-0000000bfe04', '2094-05-04'::date), ('00000000-0000-0000-0000-0000000bfe05', '2094-05-17'::date)$$,
  'the menu removals leave a notice; the inactive employee''s removal does not');

alter table public.firms disable trigger firms_remove_open_selections;
update public.firms set package_id = '00000000-0000-0000-0000-0000000bf004' where id = '00000000-0000-0000-0000-0000000bff04';
alter table public.firms enable trigger firms_remove_open_selections;
select is(app.remove_stale_open_selections(), 2, 'rows chosen under the firm''s old package are removed');
select is_empty(
  $$select 1 from public.selections where firm_id = '00000000-0000-0000-0000-0000000bff04'$$,
  'the firm has no open rows from its old package left');
select is(
  (select count(*)::int from app.selection_notices where employee_id::text like '00000000-0000-0000-0000-0000000bfe%'), 4,
  'their employees get a notice to choose again');
select is(
  (select count(*)::int from public.selections where id::text like '00000000-0000-0000-0000-0000000bf5%' and day < '2021-01-01'), 4,
  'the clean-up never touches past rows');

select * from finish();
rollback;
