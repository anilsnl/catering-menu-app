-- #151 Selections when their basis changes: open selections (before the firm's cutoff) that can never be valid
-- again are removed, a week back in draft or a closed day only stops counting, final (locked or past) selections never
-- change, and every reader of selection counts applies the same rule. Owner decisions: open questions 39–42, and the
-- later owner answers on sessions and days in knowledge/raw (a firm's day missed while its week was a draft is not
-- counted; a day's open/closed state locks at its first cutoff).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(111);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). Open selections live in May 2094 (same calendar as May 2027: Monday 3 May), final ones
-- on Monday 6 January 2020. The employee RPC path needs the current week (selections are open only for it), so the
-- cutoff is moved to the end of the day there. Cutoffs that must have passed today are 00:00:00 and cutoffs that must
-- not have passed are 23:59:59.999999, so the outcome does not depend on the time of day (now() is fixed within the
-- transaction).
-- ---------------------------------------------------------------------------
update public.tenant_settings
set timezone = 'Europe/Istanbul', default_cutoff_time = '23:59:59.999999', default_workdays = '{1,2,3,4,5}'
where id;

create temp table k as
select
  (now() at time zone 'Europe/Istanbul')::date as today,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date as this_mon,
  (select id from public.categories where key = 'main') as c_main,
  (select id from public.categories where key = 'soup') as c_soup;
grant select on k to public;

-- Results of employee RPC calls made as anon.
create temp table r (name text primary key, v jsonb);
grant all on r to public;
-- SQLSTATE and hint of calls that are expected to fail, by case.
create temp table h (name text primary key, state text, hint text);
grant all on h to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000151a1', 'admin151@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000151b1', 'firmadmin151@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000151a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000151b1', 'firm_admin', 'Firm admin');

insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-00000151a001', '{"tr":"Standart"}'),
  ('00000000-0000-0000-0000-00000151a002', '{"tr":"Premium"}'),
  ('00000000-0000-0000-0000-00000151a003', '{"tr":"Diyet"}'),
  ('00000000-0000-0000-0000-00000151a004', '{"tr":"Ekonomik"}'),
  ('00000000-0000-0000-0000-00000151a005', '{"tr":"Kurumsal"}'),
  ('00000000-0000-0000-0000-00000151a006', '{"tr":"Hafif"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000151d001', (select c_main from k), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000151d002', (select c_main from k), '{"tr":"Karnıyarık"}'),
  ('00000000-0000-0000-0000-00000151d003', (select c_soup from k), '{"tr":"Mercimek"}'),
  ('00000000-0000-0000-0000-00000151d004', (select c_main from k), '{"tr":"Mantı"}'),
  ('00000000-0000-0000-0000-00000151d005', (select c_main from k), '{"tr":"Kuru fasulye"}'),
  ('00000000-0000-0000-0000-00000151d006', (select c_main from k), '{"tr":"Etli nohut"}'),
  ('00000000-0000-0000-0000-00000151d007', (select c_main from k), '{"tr":"Patates oturtma"}');
insert into public.firms (id, name, slug, package_id, quota, cutoff_time) values
  ('00000000-0000-0000-0000-00000151f001', 'Aksoy', 'test151-aksoy', '00000000-0000-0000-0000-00000151a001', 10, null),
  ('00000000-0000-0000-0000-00000151f002', 'Bereket', 'test151-bereket', '00000000-0000-0000-0000-00000151a001', 10, null),
  ('00000000-0000-0000-0000-00000151f003', 'Deniz', 'test151-deniz', '00000000-0000-0000-0000-00000151a002', 10, null),
  ('00000000-0000-0000-0000-00000151f004', 'Kuzey', 'test151-kuzey', '00000000-0000-0000-0000-00000151a003', 10, '23:59:59.999999'),
  -- Package a004, current week: f005's cutoff for today has passed (also today's first cutoff), f006's has not.
  ('00000000-0000-0000-0000-00000151f005', 'Ekin', 'test151-ekin', '00000000-0000-0000-0000-00000151a004', 10, '00:00:00'),
  ('00000000-0000-0000-0000-00000151f006', 'Fidan', 'test151-fidan', '00000000-0000-0000-0000-00000151a004', 10, '23:59:59.999999'),
  -- Package a005, current week: f007 moves to another package after its cutoff (final selections keep their menu).
  ('00000000-0000-0000-0000-00000151f007', 'Gok', 'test151-gok', '00000000-0000-0000-0000-00000151a005', 10, '00:00:00'),
  ('00000000-0000-0000-0000-00000151f008', 'Hazar', 'test151-hazar', '00000000-0000-0000-0000-00000151a005', 10, '23:59:59.999999'),
  -- Package a006, May 2094: a week that goes back to draft and is deleted.
  ('00000000-0000-0000-0000-00000151f009', 'Irmak', 'test151-irmak', '00000000-0000-0000-0000-00000151a006', 10, null);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000151b1', '00000000-0000-0000-0000-00000151f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000151e001', '00000000-0000-0000-0000-00000151f001', 'Ali', 'Kaya', '1511'),
  ('00000000-0000-0000-0000-00000151e002', '00000000-0000-0000-0000-00000151f001', 'Ayşe', 'Ak', '1512'),
  ('00000000-0000-0000-0000-00000151e003', '00000000-0000-0000-0000-00000151f002', 'Can', 'Öz', '1513'),
  ('00000000-0000-0000-0000-00000151e004', '00000000-0000-0000-0000-00000151f003', 'Deniz', 'Er', '1514'),
  ('00000000-0000-0000-0000-00000151e005', '00000000-0000-0000-0000-00000151f004', 'Elif', 'Su', '1515'),
  ('00000000-0000-0000-0000-00000151e006', '00000000-0000-0000-0000-00000151f001', 'Fatma', 'Ay', '1516'),
  ('00000000-0000-0000-0000-00000151e007', '00000000-0000-0000-0000-00000151f005', 'Gul', 'Er', '1517'),
  ('00000000-0000-0000-0000-00000151e008', '00000000-0000-0000-0000-00000151f006', 'Hale', 'Uz', '1518'),
  ('00000000-0000-0000-0000-00000151e009', '00000000-0000-0000-0000-00000151f007', 'Ilker', 'Tan', '1519'),
  ('00000000-0000-0000-0000-00000151e010', '00000000-0000-0000-0000-00000151f008', 'Jale', 'Kar', '1520'),
  ('00000000-0000-0000-0000-00000151e011', '00000000-0000-0000-0000-00000151f009', 'Kaan', 'Ok', '1521');
-- Today's first cutoff has passed (f005), so opening today needs maintenance.
set local app.bypass_past_day = 'on';
insert into public.service_days (day, is_open) values ((select today from k), true)
  on conflict (day) do update set is_open = true;
reset app.bypass_past_day;

-- The 2020 week is locked; its setup bypasses the menu lock (postgres only).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000151b0001', '00000000-0000-0000-0000-00000151a001', '2094-05-03', 'published'),
  ('00000000-0000-0000-0000-0000151b0002', '00000000-0000-0000-0000-00000151a002', '2094-05-03', 'published'),
  ('00000000-0000-0000-0000-0000151b0003', '00000000-0000-0000-0000-00000151a001', '2020-01-06', 'published'),
  ('00000000-0000-0000-0000-0000151b0004', '00000000-0000-0000-0000-00000151a003', (select this_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000151b0005', '00000000-0000-0000-0000-00000151a004', (select this_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000151b0006', '00000000-0000-0000-0000-00000151a005', (select this_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000151b0007', '00000000-0000-0000-0000-00000151a006', '2094-05-10', 'published');
insert into public.menu_items (id, weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-000001510101', '00000000-0000-0000-0000-0000151b0001', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-000001510102', '00000000-0000-0000-0000-0000151b0001', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d002'),
  ('00000000-0000-0000-0000-000001510103', '00000000-0000-0000-0000-0000151b0001', '2094-05-03', (select c_soup from k), '00000000-0000-0000-0000-00000151d003'),
  ('00000000-0000-0000-0000-000001510104', '00000000-0000-0000-0000-0000151b0001', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-000001510105', '00000000-0000-0000-0000-0000151b0001', '2094-05-04', (select c_soup from k), '00000000-0000-0000-0000-00000151d003'),
  ('00000000-0000-0000-0000-000001510106', '00000000-0000-0000-0000-0000151b0001', '2094-05-05', (select c_soup from k), '00000000-0000-0000-0000-00000151d003'),
  ('00000000-0000-0000-0000-000001510107', '00000000-0000-0000-0000-0000151b0002', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-000001510109', '00000000-0000-0000-0000-0000151b0002', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d005'),
  ('00000000-0000-0000-0000-000001510108', '00000000-0000-0000-0000-0000151b0003', '2020-01-06', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-000001510110', '00000000-0000-0000-0000-0000151b0004', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d004'),
  ('00000000-0000-0000-0000-000001510111', '00000000-0000-0000-0000-0000151b0004', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-000001510112', '00000000-0000-0000-0000-0000151b0004', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d002'),
  ('00000000-0000-0000-0000-000001510113', '00000000-0000-0000-0000-0000151b0005', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d006'),
  ('00000000-0000-0000-0000-000001510114', '00000000-0000-0000-0000-0000151b0006', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d007'),
  ('00000000-0000-0000-0000-000001510115', '00000000-0000-0000-0000-0000151b0007', '2094-05-11', (select c_main from k), '00000000-0000-0000-0000-00000151d001');
reset app.bypass_menu_lock;

-- Selections outside the current week only exist through maintenance; the rules themselves are in schema.test.sql.
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id)
select e::uuid, d::date, c, m::uuid from (values
  ('00000000-0000-0000-0000-00000151e001', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e001', '2094-05-03', (select c_soup from k), '00000000-0000-0000-0000-00000151d003'),
  ('00000000-0000-0000-0000-00000151e001', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e001', '2020-01-06', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e002', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d002'),
  ('00000000-0000-0000-0000-00000151e002', '2094-05-04', (select c_soup from k), '00000000-0000-0000-0000-00000151d003'),
  ('00000000-0000-0000-0000-00000151e003', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e003', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e003', '2020-01-06', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e004', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e004', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d005'),
  ('00000000-0000-0000-0000-00000151e006', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001'),
  ('00000000-0000-0000-0000-00000151e007', (select today::text from k), (select c_main from k), '00000000-0000-0000-0000-00000151d006'),
  ('00000000-0000-0000-0000-00000151e008', (select today::text from k), (select c_main from k), '00000000-0000-0000-0000-00000151d006'),
  ('00000000-0000-0000-0000-00000151e009', (select today::text from k), (select c_main from k), '00000000-0000-0000-0000-00000151d007'),
  ('00000000-0000-0000-0000-00000151e010', (select today::text from k), (select c_main from k), '00000000-0000-0000-0000-00000151d007'),
  ('00000000-0000-0000-0000-00000151e011', '2094-05-11', (select c_main from k), '00000000-0000-0000-0000-00000151d001')
) v(e, d, c, m);
reset app.bypass_selection_rules;

-- Employee sessions (ADR 0003): the database stores the sha256 of the token.
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at) values
  (sha256(convert_to(repeat('a', 64), 'UTF8')), '00000000-0000-0000-0000-00000151e001', '00000000-0000-0000-0000-00000151f001', now() + interval '1 hour'),
  (sha256(convert_to(repeat('b', 64), 'UTF8')), '00000000-0000-0000-0000-00000151e005', '00000000-0000-0000-0000-00000151f004', now() + interval '1 hour'),
  (sha256(convert_to(repeat('c', 64), 'UTF8')), '00000000-0000-0000-0000-00000151e007', '00000000-0000-0000-0000-00000151f005', now() + interval '1 hour');

-- Test-scoped views of the notices and selections (as postgres; app.selection_notices is not exposed).
create temp view notices as
select employee_id::text as employee, day::text as day, category_id::int as category, dish_id::text as dish
from app.selection_notices
where employee_id::text like '00000000-0000-0000-0000-00000151e%';

select is(
  (select package_id from public.selections
   where employee_id = '00000000-0000-0000-0000-00000151e001' and day = '2094-05-03' and category_id = (select c_main from k)),
  '00000000-0000-0000-0000-00000151a001'::uuid,
  'a selection records the package it was chosen from (the firm''s package)');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select throws_ok($$select * from app.selection_notices$$, '42501', null, 'notices are not readable through the API roles');
reset role;
set local role anon;
select throws_ok($$select * from public.daily_portions('2094-05-03')$$, '42501', null, 'anon cannot call the kitchen list');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- (b) A dish removed from an unlocked published day: open selections are removed and the employee gets a notice
-- ---------------------------------------------------------------------------
select is(public.menu_item_selection_impact('00000000-0000-0000-0000-000001510101'), 2,
  'preview: removing a dish counts the open selections of that package (not another package''s)');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151b1","role":"authenticated"}';
select throws_ok($$select public.menu_item_selection_impact('00000000-0000-0000-0000-000001510101')$$,
  '42501', null, 'a firm admin cannot call the menu preview');
select throws_ok($$select * from public.daily_portions('2094-05-03')$$,
  '42501', null, 'a firm admin cannot call the kitchen list (it would count without the menu)');
select throws_ok($$select * from public.firm_participation('2094-05-03')$$,
  '42501', null, 'a firm admin cannot call the day summary');
do $$
declare s text;
begin
  perform public.monthly_reconciliation(null, '2094-05-01');
exception when others then
  get stacked diagnostics s = returned_sqlstate;
  insert into h values ('reconciliation_null_firm', s, null);
end;
$$;
select results_eq($$select state from h where name = 'reconciliation_null_firm'$$, $$values ('42501'::text)$$,
  'a firm admin cannot pass a null firm to the reconciliation');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';

select lives_ok($$delete from public.menu_items where id = '00000000-0000-0000-0000-000001510101'$$,
  'the admin removes a dish from an unlocked published day');
select results_eq(
  $$select employee_id::text from public.selections where day = '2094-05-03' and dish_id = '00000000-0000-0000-0000-00000151d001'$$,
  $$values ('00000000-0000-0000-0000-00000151e004')$$,
  'the dish''s selections of that package are removed; another package''s menu keeps its selection');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e001' and day = '2094-05-03'),
  1, 'a partial day stays: the employee''s other category is kept');

reset role;
select results_eq(
  $$select * from notices order by employee$$,
  $$select * from (values
      ('00000000-0000-0000-0000-00000151e001', '2094-05-03', (select c_main::int from k), '00000000-0000-0000-0000-00000151d001'),
      ('00000000-0000-0000-0000-00000151e003', '2094-05-03', (select c_main::int from k), '00000000-0000-0000-0000-00000151d001')
    ) v(employee, day, category, dish)$$,
  'each affected employee gets a notice for that day and category');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select lives_ok($$update public.menu_items set sort = 5 where id = '00000000-0000-0000-0000-000001510103'$$,
  'reordering a published day');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e001' and day = '2094-05-03'),
  1, 'reordering removes nothing');
select lives_ok(
  $$update public.menu_items set day = '2094-05-04' where id = '00000000-0000-0000-0000-000001510102'$$,
  'the admin moves a dish to another day of a published week');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-03'),
  0, 'moving a dish removes its open selections on the old day');
reset role;
select ok(exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-03'),
  'moving a dish notifies the employees who chose it');

set local role anon;
insert into r values ('e1_week', public.employee_week(repeat('a', 64), '2094-05-03'));
reset role;
select results_eq(
  $$select d -> 'removed_selections' from r, jsonb_array_elements(v -> 'days') d where name = 'e1_week' and d ->> 'day' = '2094-05-03'$$,
  $$select jsonb_build_array(jsonb_build_object(
      'category_id', (select c_main from k),
      'dish', jsonb_build_object('id', '00000000-0000-0000-0000-00000151d001', 'name_i18n', '{"tr":"Nohut"}'::jsonb),
      'removed_at', (select created_at from app.selection_notices
                     where employee_id = '00000000-0000-0000-0000-00000151e001' and day = '2094-05-03')))$$,
  'employee_week returns the removed choice with the dish name for the menu notice');
select results_eq(
  $$select d -> 'selections' from r, jsonb_array_elements(v -> 'days') d where name = 'e1_week' and d ->> 'day' = '2094-05-03'$$,
  $$select jsonb_build_array(jsonb_build_object('category_id', (select c_soup from k), 'dish_id', '00000000-0000-0000-0000-00000151d003'))$$,
  'employee_week still returns the kept category');

-- ---------------------------------------------------------------------------
-- (d) A closed service day: selections are kept but not counted; reopening restores them
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(public.service_day_selection_impact('2094-05-04'), 5,
  'preview: closing a day counts the selections it would hide');
select lives_ok($$insert into public.service_days (day, is_open) values ('2094-05-04', false)$$, 'the admin closes a day');
select is_empty(
  $$select 1 from public.daily_portions('2094-05-04') where dish_id::text like '00000000-0000-0000-0000-00000151d%'$$,
  'a closed day has no portions');
select is(
  (select boxes::int from public.print_firms('2094-05-04') where firm_id = '00000000-0000-0000-0000-00000151f001'),
  0, 'a closed day has no boxes');
select is(
  (select count(*)::int from public.selections where day = '2094-05-04' and employee_id::text like '00000000-0000-0000-0000-00000151e%'),
  5, 'a closed day keeps its selections');
select lives_ok($$delete from public.service_days where day = '2094-05-04'$$, 'the admin reopens the day');
select results_eq(
  $$select dish_id::text, portions::int from public.daily_portions('2094-05-04')
    where dish_id::text like '00000000-0000-0000-0000-00000151d%' order by 1$$,
  $$values ('00000000-0000-0000-0000-00000151d001', 3), ('00000000-0000-0000-0000-00000151d003', 1),
           ('00000000-0000-0000-0000-00000151d005', 1)$$,
  'reopening the day counts its selections again');

-- ---------------------------------------------------------------------------
-- (c) A published week back to draft: selections are kept but not counted; republishing counts them again for
-- dishes still on the menu and removes (with a notice) the open ones whose dish left the menu
-- ---------------------------------------------------------------------------
select results_eq(
  $$select on_menu, off_menu from public.weekly_menu_selection_impact('00000000-0000-0000-0000-0000151b0001')$$,
  $$values (5, 0)$$,
  'preview: going back to draft would stop counting five selections');
select lives_ok($$update public.weekly_menus set status = 'draft' where id = '00000000-0000-0000-0000-0000151b0001'$$,
  'the admin reverts the published week to draft');
select is(
  (select count(*)::int from public.selections where package_id = '00000000-0000-0000-0000-00000151a001' and day >= '2094-05-03'),
  5, 'a draft week keeps its selections');
select results_eq(
  $$select dish_id::text, portions::int from public.daily_portions('2094-05-04')
    where dish_id::text like '00000000-0000-0000-0000-00000151d%'$$,
  $$values ('00000000-0000-0000-0000-00000151d005', 1)$$,
  'kitchen list: a draft week is not counted (another package''s published week still is)');
select is(
  (select selected_employees::int from public.firm_participation('2094-05-04') where firm_id = '00000000-0000-0000-0000-00000151f001'),
  0, 'day summary: a draft week is not counted');
select is_empty(
  $$select 1 from public.print_portions('2094-05-04', array['00000000-0000-0000-0000-00000151f001'::uuid, '00000000-0000-0000-0000-00000151f002'::uuid])$$,
  'kitchen print: a draft week is not counted');
select results_eq(
  $$select employee_id::text from public.print_selections('2094-05-04') where firm_id::text like '00000000-0000-0000-0000-00000151f%'$$,
  $$values ('00000000-0000-0000-0000-00000151e004')$$,
  'labels: a draft week is not counted');
select is(
  (select selected_employees::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000151f001', '2094-05-01') where day = '2094-05-04'),
  0, 'reconciliation: a draft week is not counted');
reset role;
set local role anon;
insert into r values ('e1_draft', public.employee_week(repeat('a', 64), '2094-05-03'));
reset role;
select is(
  (select jsonb_array_length(d -> 'selections') from r, jsonb_array_elements(v -> 'days') d where name = 'e1_draft' and d ->> 'day' = '2094-05-04'),
  0, 'employee_week: a draft week shows no selections');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select lives_ok($$delete from public.menu_items where id = '00000000-0000-0000-0000-000001510105'$$,
  'the admin removes a dish from the draft');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-04'),
  1, 'removing a dish from a draft keeps its selections');
select results_eq(
  $$select on_menu, off_menu from public.weekly_menu_selection_impact('00000000-0000-0000-0000-0000151b0001')$$,
  $$values (4, 1)$$,
  'preview: publishing would count four selections again and remove one');
select lives_ok($$update public.weekly_menus set status = 'published' where id = '00000000-0000-0000-0000-0000151b0001'$$,
  'the admin publishes the week again');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-04'),
  0, 'republishing removes the open selection whose dish left the menu');
select is(
  (select portions::int from public.daily_portions('2094-05-04') where dish_id = '00000000-0000-0000-0000-00000151d001'),
  3, 'republishing counts the dishes still on the menu again');
reset role;
select ok(exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-04'),
  'republishing notifies the employee whose dish left the menu');

-- deactivate_dish removes menu items through the same path
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(
  public.deactivate_dish('00000000-0000-0000-0000-00000151d005', true),
  '{"removed_items":1,"removed_selections":1,"kept_locked":0}'::jsonb,
  'deactivating a dish with "remove from menus" removes its open selections');
reset role;
select ok(exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e004' and day = '2094-05-04'),
  'deactivating a dish notifies the employees who chose it');

-- ---------------------------------------------------------------------------
-- (a) An employee deactivated or moved to another firm: open selections are removed, final ones stay
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151b1","role":"authenticated"}';
select is(public.employee_selection_impact('00000000-0000-0000-0000-00000151e006'), 1,
  'preview: a firm admin sees what deactivating their employee would remove');
select is(public.employee_selection_impact('00000000-0000-0000-0000-00000151e004'), 0,
  'preview: another firm''s employee reveals nothing');
select lives_ok($$update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000151e006'$$,
  'the firm admin deactivates an employee');
reset role;
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e006'),
  0, 'deactivation removes the employee''s open selections (even though a firm admin cannot delete selections)');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(public.employee_selection_impact('00000000-0000-0000-0000-00000151e003'), 1,
  'preview: moving an employee counts only open selections');
select lives_ok(
  $$update public.employees set firm_id = '00000000-0000-0000-0000-00000151f001' where id = '00000000-0000-0000-0000-00000151e003'$$,
  'the admin moves an employee to another firm');
select results_eq(
  $$select day::text, firm_id::text from public.selections where employee_id = '00000000-0000-0000-0000-00000151e003'$$,
  $$values ('2020-01-06', '00000000-0000-0000-0000-00000151f002')$$,
  'moving removes the open selections; the final one stays with the old firm');
reset role;
set local role anon;
select throws_ok($$select public.employee_selection_impact('00000000-0000-0000-0000-00000151e001')$$,
  '42501', null, 'anon cannot call the employee preview');
reset role;

-- ---------------------------------------------------------------------------
-- (e) A firm's package changes: open selections made under the old package are removed with a notice;
-- the firm's history keeps counting under the old package. A deactivated firm loses its open selections.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(public.firm_selection_impact('00000000-0000-0000-0000-00000151f001'), 2,
  'preview: changing the package counts the firm''s open selections');
select lives_ok(
  $$update public.firms set package_id = '00000000-0000-0000-0000-00000151a002' where id = '00000000-0000-0000-0000-00000151f001'$$,
  'the admin changes the firm''s package');
select is(
  (select count(*)::int from public.selections where firm_id = '00000000-0000-0000-0000-00000151f001' and day >= '2094-01-01'),
  0, 'the firm''s open selections are removed');
reset role;
select results_eq(
  $$select day, category, dish from notices where employee = '00000000-0000-0000-0000-00000151e001' order by day, category$$,
  $$select * from (values
      ('2094-05-03', (select c_main::int from k), '00000000-0000-0000-0000-00000151d001'),
      ('2094-05-03', (select c_soup::int from k), '00000000-0000-0000-0000-00000151d003'),
      ('2094-05-04', (select c_main::int from k), '00000000-0000-0000-0000-00000151d001')
    ) v(day, category, dish) order by 1, 2$$,
  'the package change notifies the employees for every removed choice');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(
  (select selected_employees::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000151f001', '2020-01-01') where day = '2020-01-06'),
  1, 'history: the old package''s day still counts in the firm''s reconciliation');
select is(
  (select portions::int from public.daily_portions('2020-01-06') where dish_id = '00000000-0000-0000-0000-00000151d001'),
  2, 'history: a moved employee''s final selection still counts');

select is(public.firm_selection_impact('00000000-0000-0000-0000-00000151f003'), 1,
  'preview: deactivating a firm counts its open selections');
select lives_ok($$update public.firms set is_active = false where id = '00000000-0000-0000-0000-00000151f003'$$,
  'the admin deactivates a firm');
select is(
  (select count(*)::int from public.selections where firm_id = '00000000-0000-0000-0000-00000151f003'),
  0, 'a deactivated firm loses its open selections');

-- A published week deleted while no day is locked: its open selections go, with a notice
reset role;
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000151e002', '2094-05-03', (select c_main from k), '00000000-0000-0000-0000-00000151d001');
reset app.bypass_selection_rules;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select lives_ok($$delete from public.weekly_menus where id = '00000000-0000-0000-0000-0000151b0002'$$,
  'the admin deletes a published week that has no locked day');
reset role;
select ok(
  not exists (select 1 from public.selections where employee_id = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-03')
  and exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e002' and day = '2094-05-03'
              and dish = '00000000-0000-0000-0000-00000151d001'),
  'deleting a published week removes its open selections with a notice');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Final days never change
-- ---------------------------------------------------------------------------
select throws_ok($$delete from public.menu_items where id = '00000000-0000-0000-0000-000001510108'$$,
  'P0001', null, 'a locked day''s menu cannot change');
reset role;
select is(
  (select count(*)::int from public.selections where day = '2020-01-06' and employee_id::text like '00000000-0000-0000-0000-00000151e%'),
  2, 'final selections survive every change above');

-- ---------------------------------------------------------------------------
-- The notice through the employee API (current week): cleared by choosing again, by clearing the category, and
-- hidden once the day's cutoff passes; the nightly purge drops past days
-- ---------------------------------------------------------------------------
set local role anon;
insert into r values ('select_d4',
  public.employee_select(repeat('b', 64), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d004'));
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
delete from public.menu_items where id = '00000000-0000-0000-0000-000001510110';
reset role;
set local role anon;
insert into r values ('e5_week', public.employee_week(repeat('b', 64), (select this_mon from k)));
reset role;
select is(
  (select d -> 'removed_selections' -> 0 -> 'dish' ->> 'id' from r, k, jsonb_array_elements(v -> 'days') d
   where name = 'e5_week' and d ->> 'day' = k.today::text),
  '00000000-0000-0000-0000-00000151d004',
  'today: the employee sees the removed choice');

set local role anon;
insert into r values ('select_d1',
  public.employee_select(repeat('b', 64), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d001'));
reset role;
select ok(
  (select v = '{"ok":true}' from r where name = 'select_d1')
  and not exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e005'),
  'choosing again clears the notice');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
delete from public.menu_items where id = '00000000-0000-0000-0000-000001510111';
reset role;
set local role anon;
insert into r values ('clear', public.employee_select(repeat('b', 64), (select today from k), (select c_main from k), null));
reset role;
select ok(
  (select v = '{"ok":true}' from r where name = 'clear')
  and not exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e005'),
  'clearing the category dismisses the notice');

set local role anon;
insert into r values ('select_d2',
  public.employee_select(repeat('b', 64), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d002'));
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
delete from public.menu_items where id = '00000000-0000-0000-0000-000001510112';
reset role;
update public.firms set cutoff_time = '00:00:00' where id = '00000000-0000-0000-0000-00000151f004';
set local role anon;
insert into r values ('e5_locked', public.employee_week(repeat('b', 64), (select this_mon from k)));
reset role;
select ok(
  (select jsonb_array_length(d -> 'removed_selections') = 0 from r, k, jsonb_array_elements(v -> 'days') d
   where name = 'e5_locked' and d ->> 'day' = k.today::text)
  and exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e005'),
  'after the cutoff the notice is no longer shown');

insert into app.selection_notices (employee_id, day, category_id, dish_id)
values ('00000000-0000-0000-0000-00000151e005', (select today - 1 from k), (select c_main from k), '00000000-0000-0000-0000-00000151d001');
select ok((app.purge_old_data() ->> 'selection_notices')::int >= 1, 'the nightly purge reports removed notices');
select results_eq(
  $$select day from notices where employee = '00000000-0000-0000-0000-00000151e005'$$,
  $$select today::text from k$$,
  'the nightly purge drops notices of past days and keeps today''s');

-- ---------------------------------------------------------------------------
-- A week republished after a firm's cutoff passed while it was a draft (owner decision): the
-- kitchen never got that firm's list for the day, so its kept selections are not counted. Package a004, today: f005's
-- cutoff (00:00:00) has passed, f006's (end of day) has not.
-- ---------------------------------------------------------------------------
-- Today's first cutoff has passed, so unpublishing the week takes maintenance (menu lock). now() is fixed within the
-- transaction, so the time the week went back to draft is then set to yesterday, before both cutoffs, which is when
-- the lock allows it in real use.
set local app.bypass_menu_lock = 'on';
update public.weekly_menus set status = 'draft' where id = '00000000-0000-0000-0000-0000151b0005';
select is((select unpublished_at from public.weekly_menus where id = '00000000-0000-0000-0000-0000151b0005'), now(),
  'going back to draft records when');
update public.weekly_menus set unpublished_at = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000151b0005';
reset app.bypass_menu_lock;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is((select on_menu from public.weekly_menu_selection_impact('00000000-0000-0000-0000-0000151b0005')), 1,
  'preview: publishing again would count only the firm whose cutoff has not passed');
select lives_ok($$update public.weekly_menus set status = 'published' where id = '00000000-0000-0000-0000-0000151b0005'$$,
  'the admin publishes the week again after one firm''s cutoff passed');
select results_eq(
  $$select portions::int from public.daily_portions((select today from k)) where dish_id = '00000000-0000-0000-0000-00000151d006'$$,
  $$values (1)$$,
  'kitchen list: the firm whose cutoff passed while the week was a draft is not counted');
select results_eq(
  $$select firm_id::text, selected_employees::int from public.firm_participation((select today from k))
    where firm_id in ('00000000-0000-0000-0000-00000151f005', '00000000-0000-0000-0000-00000151f006') order by 1$$,
  $$values ('00000000-0000-0000-0000-00000151f005', 0), ('00000000-0000-0000-0000-00000151f006', 1)$$,
  'day summary: the missed firm counts 0, the other firm counts');
select results_eq(
  $$select firm_id::text, boxes::int from public.print_firms((select today from k))
    where firm_id in ('00000000-0000-0000-0000-00000151f005', '00000000-0000-0000-0000-00000151f006') order by 1$$,
  $$values ('00000000-0000-0000-0000-00000151f005', 0), ('00000000-0000-0000-0000-00000151f006', 1)$$,
  'boxes: the missed firm has none');
select results_eq(
  $$select firm_id::text, portions::int from public.print_portions((select today from k),
      array['00000000-0000-0000-0000-00000151f005'::uuid, '00000000-0000-0000-0000-00000151f006'::uuid])$$,
  $$values ('00000000-0000-0000-0000-00000151f006', 1)$$,
  'kitchen print: only the firm whose cutoff had not passed');
select results_eq(
  $$select employee_id::text from public.print_selections((select today from k),
      array['00000000-0000-0000-0000-00000151f005'::uuid, '00000000-0000-0000-0000-00000151f006'::uuid])$$,
  $$values ('00000000-0000-0000-0000-00000151e008')$$,
  'labels: only the firm whose cutoff had not passed');
select is(
  (select selected_employees::int from k, public.monthly_reconciliation('00000000-0000-0000-0000-00000151f005', k.today) r
   where r.day = k.today),
  0, 'reconciliation: the missed firm''s day counts 0');
select is(
  (select selected_employees::int from k, public.monthly_reconciliation('00000000-0000-0000-0000-00000151f006', k.today) r
   where r.day = k.today),
  1, 'reconciliation: the other firm''s day counts');
reset role;
set local role anon;
insert into r values ('e7_republished', public.employee_week(repeat('c', 64), (select this_mon from k)));
reset role;
select is(
  (select jsonb_array_length(d -> 'selections') from r, k, jsonb_array_elements(v -> 'days') d
   where name = 'e7_republished' and d ->> 'day' = k.today::text),
  0, 'employee_week: the uncounted choice is not shown as chosen');
select is(
  (select count(*)::int from public.selections where day = (select today from k)
     and employee_id in ('00000000-0000-0000-0000-00000151e007', '00000000-0000-0000-0000-00000151e008')),
  2, 'both selections are kept');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
update public.weekly_menus set unpublished_at = null where id = '00000000-0000-0000-0000-0000151b0005';
reset role;
select is(
  (select unpublished_at from public.weekly_menus where id = '00000000-0000-0000-0000-0000151b0005'),
  now() - interval '1 day', 'the time the week went back to draft is kept by the server');

select results_eq(
  $$select firm_id::text, day from app.weekly_menu_missed_days where weekly_menu_id = '00000000-0000-0000-0000-0000151b0005'$$,
  $$select '00000000-0000-0000-0000-00000151f005', today from k$$,
  'republishing records the missed firm day');

-- The decision is recorded, not recomputed (review D5): moving f005's cutoff later, or the time the week went back
-- to draft, does not bring the missed day back. Moving a cutoff later also keeps today's service state locked.
update public.firms set cutoff_time = '23:59:59.999999' where id = '00000000-0000-0000-0000-00000151f005';
set local app.bypass_menu_lock = 'on';
update public.weekly_menus set unpublished_at = now() where id = '00000000-0000-0000-0000-0000151b0005';
reset app.bypass_menu_lock;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';
select is(
  (select portions::int from public.daily_portions((select today from k)) where dish_id = '00000000-0000-0000-0000-00000151d006'),
  1, 'a later cutoff change does not count the missed day again');
reset role;
select ok(exists (select 1 from app.service_day_locks where day = (select today from k)),
  'moving a cutoff later after today''s first cutoff records today''s lock');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- A final selection keeps its menu (review D2): f007 (cutoff passed) moves from package a005 to a001; a005's day stays
-- locked because f007 has selections of it that day.
-- ---------------------------------------------------------------------------
select lives_ok(
  $$update public.firms set package_id = '00000000-0000-0000-0000-00000151a001' where id = '00000000-0000-0000-0000-00000151f007'$$,
  'the admin moves a firm to another package after its cutoff');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e009'), 1,
  'the moved firm''s final selection stays');
do $$
declare s text; v text;
begin
  delete from public.menu_items where id = '00000000-0000-0000-0000-000001510114';
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('remove_final_dish', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'remove_final_dish'$$, $$values ('P0001'::text, 'menu_locked'::text)$$,
  'the dish cannot be removed from that day');
do $$
declare s text; v text;
begin
  update public.weekly_menus set status = 'draft' where id = '00000000-0000-0000-0000-0000151b0006';
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('revert_final_week', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'revert_final_week'$$, $$values ('P0001'::text, 'menu_locked'::text)$$,
  'the week cannot go back to draft');
do $$
declare s text; v text;
begin
  delete from public.weekly_menus where id = '00000000-0000-0000-0000-0000151b0006';
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('delete_final_week', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'delete_final_week'$$, $$values ('P0001'::text, 'menu_locked'::text)$$,
  'the week cannot be deleted');
select results_eq(
  $$select firm_id::text, boxes::int from public.print_firms((select today from k))
    where firm_id in ('00000000-0000-0000-0000-00000151f007', '00000000-0000-0000-0000-00000151f008') order by 1$$,
  $$values ('00000000-0000-0000-0000-00000151f007', 1), ('00000000-0000-0000-0000-00000151f008', 1)$$,
  'both firms'' boxes still count');

-- ---------------------------------------------------------------------------
-- Deleting a week that went back to draft removes the open selections it kept, with a notice (review D8)
-- ---------------------------------------------------------------------------
select lives_ok($$update public.weekly_menus set status = 'draft' where id = '00000000-0000-0000-0000-0000151b0007'$$,
  'the admin reverts a published week');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000151e011'), 1,
  'the draft keeps its selection');
select lives_ok($$delete from public.weekly_menus where id = '00000000-0000-0000-0000-0000151b0007'$$,
  'the admin deletes the draft week');
reset role;
select ok(
  not exists (select 1 from public.selections where employee_id = '00000000-0000-0000-0000-00000151e011')
  and exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e011' and day = '2094-05-11'),
  'deleting the reverted week removes its open selection with a notice');

-- ---------------------------------------------------------------------------
-- KVKK: anonymization and firm deactivation remove notices directly (review S1)
-- ---------------------------------------------------------------------------
-- e006 was deactivated above; a notice left for them (e.g. by maintenance) goes with the anonymization.
insert into app.selection_notices (employee_id, day, category_id, dish_id)
values ('00000000-0000-0000-0000-00000151e006', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001');
update public.employees set anonymized_at = now(), first_name = '—', last_name = '—', phone_last4 = '0000'
where id = '00000000-0000-0000-0000-00000151e006';
select ok(not exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e006'),
  'anonymizing an already inactive employee removes their notices');
select ok(exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e011'),
  'precondition: f009''s employee has a notice');
update public.firms set is_active = false where id = '00000000-0000-0000-0000-00000151f009';
select ok(not exists (select 1 from notices where employee = '00000000-0000-0000-0000-00000151e011'),
  'deactivating the firm removes its employees'' notices');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000151a1","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- A day's open/closed state locks at its first cutoff (owner decision): today's first cutoff (f007, 00:00:00) has
-- passed and today's lock is recorded; tomorrow's has not.
-- ---------------------------------------------------------------------------
do $$
declare s text; v text;
begin
  update public.service_days set is_open = false where day = (select today from k);
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('close_today', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'close_today'$$, $$values ('P0001'::text, 'day_locked'::text)$$,
  'today cannot be closed after its first cutoff (hint day_locked)');
do $$
declare s text; v text;
begin
  delete from public.service_days where day = (select today from k);
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('reset_today', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'reset_today'$$, $$values ('P0001'::text, 'day_locked'::text)$$,
  'today cannot go back to the default workdays after its first cutoff');
do $$
declare s text; v text;
begin
  insert into public.service_days (day, is_open) values ((select today - 1 from k), false);
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('close_yesterday', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'close_yesterday'$$, $$values ('P0001'::text, 'past_day'::text)$$,
  'a past day keeps its own hint (past_day)');
select lives_ok($$update public.service_days set note = 'Late delivery' where day = (select today from k)$$,
  'the note of a locked day can still change');
select is(public.is_service_day((select today from k)), true, 'today is still open');
select lives_ok($$insert into public.service_days (day, is_open) values ((select today + 1 from k), false)
                  on conflict (day) do update set is_open = false$$,
  'tomorrow can be closed (its first cutoff has not passed)');
select lives_ok($$delete from public.service_days where day = (select today + 1 from k)$$,
  'tomorrow can go back to the default workdays');
reset role;
set local request.jwt.claims = '{}';
select throws_ok($$update public.service_days set is_open = false where day = (select today from k)$$,
  'P0001', null, 'maintenance without the bypass is locked out too');
set local app.bypass_past_day = 'on';
select lives_ok($$update public.service_days set is_open = true where day = (select today from k)$$,
  'maintenance with app.bypass_past_day can still correct the day');

-- Changing the default workdays after today's first cutoff freezes today's state like a past day's; a later day with
-- the same weekday follows the new rule.
delete from public.service_days where day in ((select today from k), (select today + 7 from k));
reset app.bypass_past_day;
create temp table wd as
select extract(isodow from k.today)::smallint as dow,
       extract(isodow from k.today)::smallint = any (ts.default_workdays) as was_open
from k, public.tenant_settings ts where ts.id;
update public.tenant_settings ts
set default_workdays = case when wd.was_open then array_remove(ts.default_workdays, wd.dow)
                            else ts.default_workdays || wd.dow end
from wd where ts.id;
select results_eq($$select is_open from public.service_days where day = (select today from k)$$,
  $$select was_open from wd$$,
  'a default workdays change keeps today''s state once its first cutoff has passed');
select is(public.is_service_day((select today + 7 from k)), (select not was_open from wd),
  'next week''s same weekday follows the new default workdays');

select * from finish();
rollback;
