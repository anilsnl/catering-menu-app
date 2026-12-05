-- #151 Selections when their basis changes: open selections (before the firm's cutoff) that can never be valid
-- again are removed, a week back in draft or a closed day only stops counting, final (locked or past) selections never
-- change, and every reader of selection counts applies the same rule. Owner decisions: open questions 39–42.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(68);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). Open selections live in May 2094 (same calendar as May 2027: Monday 3 May), final ones
-- on Monday 6 January 2020. The employee RPC path needs the current week (selections are open only for it), so the
-- cutoff is moved to the end of the day there.
-- ---------------------------------------------------------------------------
update public.tenant_settings
set timezone = 'Europe/Istanbul', default_cutoff_time = '23:59:59', default_workdays = '{1,2,3,4,5}'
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

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000151a1', 'admin151@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000151b1', 'firmadmin151@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000151a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000151b1', 'firm_admin', 'Firm admin');

insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-00000151a001', '{"tr":"Standart"}'),
  ('00000000-0000-0000-0000-00000151a002', '{"tr":"Premium"}'),
  ('00000000-0000-0000-0000-00000151a003', '{"tr":"Diyet"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000151d001', (select c_main from k), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000151d002', (select c_main from k), '{"tr":"Karnıyarık"}'),
  ('00000000-0000-0000-0000-00000151d003', (select c_soup from k), '{"tr":"Mercimek"}'),
  ('00000000-0000-0000-0000-00000151d004', (select c_main from k), '{"tr":"Mantı"}'),
  ('00000000-0000-0000-0000-00000151d005', (select c_main from k), '{"tr":"Kuru fasulye"}');
insert into public.firms (id, name, slug, package_id, quota, cutoff_time) values
  ('00000000-0000-0000-0000-00000151f001', 'Aksoy', 'test151-aksoy', '00000000-0000-0000-0000-00000151a001', 10, null),
  ('00000000-0000-0000-0000-00000151f002', 'Bereket', 'test151-bereket', '00000000-0000-0000-0000-00000151a001', 10, null),
  ('00000000-0000-0000-0000-00000151f003', 'Deniz', 'test151-deniz', '00000000-0000-0000-0000-00000151a002', 10, null),
  ('00000000-0000-0000-0000-00000151f004', 'Kuzey', 'test151-kuzey', '00000000-0000-0000-0000-00000151a003', 10, '23:59:59');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000151b1', '00000000-0000-0000-0000-00000151f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000151e001', '00000000-0000-0000-0000-00000151f001', 'Ali', 'Kaya', '1511'),
  ('00000000-0000-0000-0000-00000151e002', '00000000-0000-0000-0000-00000151f001', 'Ayşe', 'Ak', '1512'),
  ('00000000-0000-0000-0000-00000151e003', '00000000-0000-0000-0000-00000151f002', 'Can', 'Öz', '1513'),
  ('00000000-0000-0000-0000-00000151e004', '00000000-0000-0000-0000-00000151f003', 'Deniz', 'Er', '1514'),
  ('00000000-0000-0000-0000-00000151e005', '00000000-0000-0000-0000-00000151f004', 'Elif', 'Su', '1515'),
  ('00000000-0000-0000-0000-00000151e006', '00000000-0000-0000-0000-00000151f001', 'Fatma', 'Ay', '1516');
insert into public.service_days (day, is_open) values ((select today from k), true)
  on conflict (day) do update set is_open = true;

-- The 2020 week is locked; its setup bypasses the menu lock (postgres only).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000151b0001', '00000000-0000-0000-0000-00000151a001', '2094-05-03', 'published'),
  ('00000000-0000-0000-0000-0000151b0002', '00000000-0000-0000-0000-00000151a002', '2094-05-03', 'published'),
  ('00000000-0000-0000-0000-0000151b0003', '00000000-0000-0000-0000-00000151a001', '2020-01-06', 'published'),
  ('00000000-0000-0000-0000-0000151b0004', '00000000-0000-0000-0000-00000151a003', (select this_mon from k), 'published');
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
  ('00000000-0000-0000-0000-000001510112', '00000000-0000-0000-0000-0000151b0004', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000151d002');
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
  ('00000000-0000-0000-0000-00000151e006', '2094-05-04', (select c_main from k), '00000000-0000-0000-0000-00000151d001')
) v(e, d, c, m);
reset app.bypass_selection_rules;

-- Employee sessions (ADR 0003): the database stores the sha256 of the token.
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at) values
  (sha256(convert_to(repeat('a', 64), 'UTF8')), '00000000-0000-0000-0000-00000151e001', '00000000-0000-0000-0000-00000151f001', now() + interval '1 hour'),
  (sha256(convert_to(repeat('b', 64), 'UTF8')), '00000000-0000-0000-0000-00000151e005', '00000000-0000-0000-0000-00000151f004', now() + interval '1 hour');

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
update public.firms set cutoff_time = '00:00:01' where id = '00000000-0000-0000-0000-00000151f004';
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

select * from finish();
rollback;
