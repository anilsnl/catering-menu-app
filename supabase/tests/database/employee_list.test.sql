-- #16, #25 çalışan listesi: son seçim görünümü; #17 içe aktarmadan sonra tam telefon hiçbir tabloda yok.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Yılmaz', '4521'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Demir', '3390'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f002', 'Can', 'Öz', '7745');
update public.tenant_settings set default_workdays = '{1,2,3,4,5}' where id;

-- Final (past) selections: May 2021 has the same calendar as May 2027 (Monday 3 May). They count only for dishes on
-- the published menu (#151); the past week's setup bypasses the menu lock.
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', '2021-05-03', 'published');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b1', '2021-05-03', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b1', '2021-05-04', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001');
reset app.bypass_menu_lock;

-- Ayşe iki gün seçti (son işlem 4 Mayıs 09:58), Can başka firmada; Elif hiç seçmedi
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id, created_at, updated_at) values
  ('00000000-0000-0000-0000-00000000e001', '2021-05-03', (select id from public.categories where key = 'main'),
   '00000000-0000-0000-0000-00000000d001', '2021-05-03 06:12+00', '2021-05-03 06:12+00'),
  ('00000000-0000-0000-0000-00000000e001', '2021-05-04', (select id from public.categories where key = 'main'),
   '00000000-0000-0000-0000-00000000d001', '2021-05-04 06:58+00', '2021-05-04 06:58+00'),
  ('00000000-0000-0000-0000-00000000e003', '2021-05-04', (select id from public.categories where key = 'main'),
   '00000000-0000-0000-0000-00000000d001', '2021-05-04 07:02+00', '2021-05-04 07:02+00');
reset app.bypass_selection_rules;

select ok(exists (select 1 from pg_views where schemaname = 'public' and viewname = 'employee_last_selection'),
  'son seçim görünümü var');

-- Catering yöneticisi: tüm firmalar
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select results_eq(
  $$select employee_id::text, firm_id::text, last_selected_at from public.employee_last_selection order by 1$$,
  $$values ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', '2021-05-04 06:58+00'::timestamptz),
           ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f002', '2021-05-04 07:02+00'::timestamptz)$$,
  'admin: çalışan başına son seçim işlemi; hiç seçmeyen yok');

-- Firma yetkilisi: yalnızca kendi firması
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select results_eq(
  $$select employee_id::text from public.employee_last_selection$$,
  $$values ('00000000-0000-0000-0000-00000000e001')$$,
  'yetkili: yalnızca kendi firmasının çalışanları');
select is_empty(
  $$select 1 from public.employee_last_selection where firm_id = '00000000-0000-0000-0000-00000000f002'$$,
  'yetkili: başka firmanın id''siyle sorgu boş döner (RLS)');

-- Pasife alınan çalışanın geçmiş seçimi raporda ve son seçimde kalır
update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e001';
select is((select is_active from public.employees where id = '00000000-0000-0000-0000-00000000e001'), false,
  'yetkili: çalışanı pasife alır');
select is(
  (select selected_employees::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2021-05-15')
   where day = '2021-05-04'),
  1, 'pasife alınan çalışanın geçmiş seçimi mutabakatta kalır');
select isnt_empty(
  $$select 1 from public.employee_last_selection where employee_id = '00000000-0000-0000-0000-00000000e001'$$,
  'pasife alınan çalışanın son seçimi görünür');

reset role;
set local role anon;
select throws_ok($$select 1 from public.employee_last_selection$$, '42501', null, 'anonim okuyamaz');

-- #17: içe aktarmada tam telefon gelse bile hiçbir tabloda kalmaz (istemci yalnızca son 4 haneyi gönderir;
-- `phone` alanlı satır reddedilir). Bütün metin/json kolonları taranır.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  (public.import_employees('00000000-0000-0000-0000-00000000f001', $j$[
     {"first_name": "Zeynep", "last_name": "Çelik", "last4": "4567"},
     {"first_name": "Deniz", "last_name": "Ak", "phone": "0532 123 45 67"}
   ]$j$::jsonb, false) -> 'summary' ->> 'insert')::int,
  1, 'içe aktarma: son 4 haneli satır yazılır, tam telefonlu satır reddedilir');

reset role;
create temp table phone_hits (tbl text, col text, hits bigint);
do $$
declare
  c record;
  n bigint;
begin
  for c in
    select col.table_schema, col.table_name, col.column_name
    from information_schema.columns col
    join information_schema.tables t
      on t.table_schema = col.table_schema and t.table_name = col.table_name and t.table_type = 'BASE TABLE'
    where col.table_schema in ('public', 'app')
      and col.data_type in ('text', 'character', 'character varying', 'json', 'jsonb', 'ARRAY')
  loop
    execute format(
      'select count(*) from %I.%I where regexp_replace(%I::text, ''\D'', '''', ''g'') like ''%%5321234567%%''',
      c.table_schema, c.table_name, c.column_name
    ) into n;
    if n > 0 then
      insert into phone_hits values (c.table_schema || '.' || c.table_name, c.column_name, n);
    end if;
  end loop;
end;
$$;
select is_empty('select * from phone_hits', 'tam telefon numarası hiçbir tabloda yok');

select * from finish();
rollback;
