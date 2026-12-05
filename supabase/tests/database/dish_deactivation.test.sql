-- #80 Pasife alınan yemek: ileri tarihli menüler için önizleme ve yöneticinin seçimi.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak). Bugün tenant saat diliminde; kapanış saatleri gün sonuna alınır ki
-- "bugün" kilitli olmasın, geçmiş hafta kilitli olsun. Kurulum menü kilidini atlatır.
-- ---------------------------------------------------------------------------
update public.tenant_settings set timezone = 'Europe/Istanbul', default_cutoff_time = '23:59:59' where id;
create temp table k as
select
  (now() at time zone 'Europe/Istanbul')::date as today,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date as this_mon,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 7 as next_mon,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date - 7 as past_mon,
  (select id from public.categories where key = 'main') as c_main;
grant select on k to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000080a1', 'admin80@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000080b1', 'yetkili80@test.local', 'authenticated', 'authenticated');
insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-00000080a001', '{"tr":"Standart"}'),
  ('00000000-0000-0000-0000-00000080a002', '{"tr":"Premium"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000080d001', (select c_main from k), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000080d002', (select c_main from k), '{"tr":"Kuru fasulye"}');
insert into public.firms (id, name, slug, package_id, quota, cutoff_time, qr_token) values
  ('00000000-0000-0000-0000-00000080f001', 'Aksoy', 'test80-aksoy', '00000000-0000-0000-0000-00000080a001', 10, '23:59:59', 'qr80-aksoy'),
  ('00000000-0000-0000-0000-00000080f002', 'Deniz', 'test80-deniz', '00000000-0000-0000-0000-00000080a002', 10, '23:59:59', 'qr80-deniz');
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000080a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000080b1', 'firm_admin', 'Yetkili');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000080b1', '00000000-0000-0000-0000-00000080f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000080e001', '00000000-0000-0000-0000-00000080f001', 'Ali', 'Kaya', '0801'),
  ('00000000-0000-0000-0000-00000080e002', '00000000-0000-0000-0000-00000080f002', 'Ayşe', 'Ak', '0802');
-- Today's first cutoff may have passed (any active firm, seed included), which locks its service state (#151).
set local app.bypass_past_day = 'on';
insert into public.service_days values ((select today from k), true, 'Test') on conflict (day) do update set is_open = true;
reset app.bypass_past_day;

set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000008000b0', '00000000-0000-0000-0000-00000080a001', (select past_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000008000b1', '00000000-0000-0000-0000-00000080a001', (select this_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000008000b2', '00000000-0000-0000-0000-00000080a001', (select next_mon from k), 'draft'),
  ('00000000-0000-0000-0000-0000008000b3', '00000000-0000-0000-0000-00000080a002', (select this_mon from k), 'published');
insert into public.menu_items (id, weekly_menu_id, day, category_id, dish_id) values
  -- geçmiş hafta (kilitli, dokunulmaz)
  ('00000000-0000-0000-0000-000000800100', '00000000-0000-0000-0000-0000008000b0', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001'),
  -- bugün, yayında, kilitlenmemiş (kapanış gün sonu)
  ('00000000-0000-0000-0000-000000800101', '00000000-0000-0000-0000-0000008000b1', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001'),
  ('00000000-0000-0000-0000-000000800102', '00000000-0000-0000-0000-0000008000b1', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000080d002'),
  -- gelecek hafta taslak
  ('00000000-0000-0000-0000-000000800103', '00000000-0000-0000-0000-0000008000b2', (select next_mon + 2 from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001'),
  -- başka paket, bugün
  ('00000000-0000-0000-0000-000000800104', '00000000-0000-0000-0000-0000008000b3', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001');
set local app.bypass_menu_lock = 'off';

set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000080e001', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001'),
  ('00000000-0000-0000-0000-00000080e002', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001'),
  ('00000000-0000-0000-0000-00000080e001', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000080d001');
reset app.bypass_selection_rules;

-- ---------------------------------------------------------------------------
-- Yetki
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000080b1","role":"authenticated"}';
select throws_ok($$select * from public.dish_future_usage('00000000-0000-0000-0000-00000080d001')$$,
  '42501', null, 'firma yetkilisi önizlemeyi çağıramaz');
select throws_ok($$select public.deactivate_dish('00000000-0000-0000-0000-00000080d001', true)$$,
  '42501', null, 'firma yetkilisi yemeği pasife alamaz');
reset role;
set local role anon;
select throws_ok($$select public.deactivate_dish('00000000-0000-0000-0000-00000080d001', true)$$,
  '42501', null, 'anon çağıramaz');

-- ---------------------------------------------------------------------------
-- Önizleme
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000080a1","role":"authenticated"}';
select is(
  (select count(*)::int from public.dish_future_usage('00000000-0000-0000-0000-00000080d001')),
  3, 'önizleme: bugün ve sonrası, iki paket (geçmiş hafta yok)');
select is(
  (select selections::int from public.dish_future_usage('00000000-0000-0000-0000-00000080d001')
   where package_id = '00000000-0000-0000-0000-00000080a001' and day = (select today from k)),
  1, 'önizleme: seçim sayısı paketin firmalarına göre');
select is(
  (select bool_and(not locked) from public.dish_future_usage('00000000-0000-0000-0000-00000080d001')),
  true, 'önizleme: kapanışı gelmemiş günler kilitli değil');

-- ---------------------------------------------------------------------------
-- "Menülerde bırak"
-- ---------------------------------------------------------------------------
select is(
  public.deactivate_dish('00000000-0000-0000-0000-00000080d002', false),
  '{"removed_items":0,"removed_selections":0,"kept_locked":0}'::jsonb,
  'bırak: yalnızca pasife alır');
select is((select is_active from public.dishes where id = '00000000-0000-0000-0000-00000080d002'), false, 'bırak: yemek pasif');
select is((select count(*)::int from public.menu_items where dish_id = '00000000-0000-0000-0000-00000080d002'), 1, 'bırak: menü satırı duruyor');

-- ---------------------------------------------------------------------------
-- "Gelecek menülerden çıkar"
-- ---------------------------------------------------------------------------
select is(
  public.deactivate_dish('00000000-0000-0000-0000-00000080d001', true),
  '{"removed_items":3,"removed_selections":2,"kept_locked":0}'::jsonb,
  'çıkar: kilitsiz üç gün ve o günlerin iki seçimi tek işlemde silinir');
select is((select is_active from public.dishes where id = '00000000-0000-0000-0000-00000080d001'), false, 'çıkar: yemek pasif');
select is(
  (select array_agg(id order by id) from public.menu_items where dish_id = '00000000-0000-0000-0000-00000080d001'),
  array['00000000-0000-0000-0000-000000800100']::uuid[],
  'çıkar: geçmiş haftanın satırı kalır');
select is(
  (select count(*)::int from public.selections where dish_id = '00000000-0000-0000-0000-00000080d001' and day = (select past_mon from k)),
  1, 'çıkar: geçmiş seçim (mutabakat) kalır');
select throws_ok(
  $$select public.deactivate_dish('00000000-0000-0000-0000-0000000000ff', true)$$,
  'P0001', 'Dish not found', 'a dish that does not exist');

-- Kilitli gün: kapanış geçmiş say (genel kapanışı gün başına çek) → bugünün satırı kalır
reset role;
update public.tenant_settings set default_cutoff_time = '00:00:01' where id;
set local app.bypass_menu_lock = 'on';
update public.dishes set is_active = true where id = '00000000-0000-0000-0000-00000080d002';
set local app.bypass_menu_lock = 'off';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000080a1","role":"authenticated"}';
select is(
  public.deactivate_dish('00000000-0000-0000-0000-00000080d002', true),
  '{"removed_items":0,"removed_selections":0,"kept_locked":1}'::jsonb,
  'kilitli güne dokunulmaz, sayısı döner');
select is((select count(*)::int from public.menu_items where dish_id = '00000000-0000-0000-0000-00000080d002'), 1, 'kilitli günün satırı duruyor');

reset role;
select * from finish();
rollback;
