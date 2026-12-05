-- #101 Cross-firm employee search: first/last name across firms, with firm name, capped and paged.
-- Run with `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'rolsuz@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 50),
  ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', 50);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Şahin', '1001', true),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f002', 'Ayşe', 'Şahinler', '1002', true),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f002', 'Şahin', 'Ak Yıldız', '1003', false),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Çelik', '1004', true),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-00000000f002', 'Can', 'Sa%hin', '1005', true),
  ('00000000-0000-0000-0000-00000000e006', '00000000-0000-0000-0000-00000000f001', 'Kerem', 'Şahin', '1006', true);
-- 120 inactive employees for the limit test (inactive ones do not count against the quota)
insert into public.employees (firm_id, first_name, last_name, phone_last4, is_active)
select '00000000-0000-0000-0000-00000000f002', 'Person ' || lpad(g::text, 3, '0'), 'Bulk', lpad(g::text, 4, '0'), false
from generate_series(1, 120) g;
-- Anonymized employees never show up in search
update public.employees set first_name = '—', last_name = '—', is_active = false, anonymized_at = now()
where id = '00000000-0000-0000-0000-00000000e006';

-- The local/CI database also contains seed employees: assertions are scoped to the test firms.
create temp table tf as select unnest(array['00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f002']::uuid[]) as id;
grant select on tf to public;

set local role anon;
select throws_ok($$select * from public.search_employees('sahin') where firm_id in (select id from tf)$$, '42501', null, 'anon cannot search');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select results_eq(
  $$select last_name, firm_name, is_active from public.search_employees('sahin') where firm_id in (select id from tf)$$,
  $$values ('Şahin'::text, 'Aksoy Lojistik'::text, true),
           ('Şahinler', 'Bereket Tekstil', true),
           ('Ak Yıldız', 'Bereket Tekstil', false)$$,
  'prefix on last and first name, Turkish-letter insensitive, across firms, with firm name, active first');
select results_eq(
  $$select first_name from public.search_employees('  ÇELİK ') where firm_id in (select id from tf)$$,
  $$values ('Elif'::text)$$, 'case and surrounding whitespace are ignored');
select results_eq(
  $$select last_name from public.search_employees('ayse sah') where firm_id in (select id from tf)$$,
  $$values ('Şahinler'::text)$$, 'matches "first last"');
select results_eq(
  $$select first_name from public.search_employees('ak yil') where firm_id in (select id from tf)$$,
  $$values ('Şahin'::text)$$, 'matches a two-word last name');
select results_eq(
  $$select first_name from public.search_employees('celik elif') where firm_id in (select id from tf)$$,
  $$values ('Elif'::text)$$, 'matches "last first"');
select is((select count(*)::int from public.search_employees('S') where firm_id in (select id from tf)), 0, 'a single character returns nothing');
select is((select count(*)::int from public.search_employees('%%') where firm_id in (select id from tf)), 0, 'wildcards do not match everything');
select results_eq(
  $$select last_name from public.search_employees('sa%h') where firm_id in (select id from tf)$$,
  $$values ('Sa%hin'::text)$$, 'a percent sign is matched literally');
select is((select count(*)::int from public.search_employees('— —') where firm_id in (select id from tf)), 0, 'anonymized employees cannot be found');

select results_eq(
  $$select first_name from public.search_employees('bulk', 2) where firm_id in (select id from tf)$$,
  $$values ('Person 001'::text), ('Person 002')$$, 'limit');
select results_eq(
  $$select first_name from public.search_employees('bulk', 2, 2) where firm_id in (select id from tf)$$,
  $$values ('Person 003'::text), ('Person 004')$$, 'offset');
select is((select count(*)::int from public.search_employees('bulk', 1000) where firm_id in (select id from tf)), 100,
  'the server caps the limit at 100');

-- A firm admin only sees their own firms
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select results_eq(
  $$select last_name, firm_name from public.search_employees('sahin') where firm_id in (select id from tf)$$,
  $$values ('Şahin'::text, 'Aksoy Lojistik'::text)$$,
  'a firm admin only finds employees of their own firm');

-- An account without a role finds nothing
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select is((select count(*)::int from public.search_employees('sahin') where firm_id in (select id from tf)), 0, 'an account without a role gets no results');

select * from finish();
rollback;
