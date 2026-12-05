-- #5 şema iş kuralları. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

-- Sabit kimliklerle test verisi
create temp table t as
select
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 14 as mon,
  (now() at time zone 'Europe/Istanbul')::date as today,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date as this_mon,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date - 7 as past_mon,
  (select id from public.categories where key = 'soup') as c_soup,
  (select id from public.categories where key = 'main') as c_main;

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select c_main from t), '{"tr":"Hünkâr beğendi"}'),
  ('00000000-0000-0000-0000-00000000d002', (select c_main from t), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000000d003', (select c_soup from t), '{"tr":"Tarhana"}'),
  ('00000000-0000-0000-0000-00000000d004', (select c_main from t), '{"tr":"Menüde yok"}');
insert into public.firms (id, name, slug, package_id, quota)
  values ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 2);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Selin', 'KAYA ', '0873');

-- Ad normalizasyonu
select is(public.normalize_name('  Şahin  '), 'SAHIN', 'normalize_name: Türkçe karakter ve boşluk');
select is(public.normalize_name('IŞIK'), 'ISIK', 'normalize_name: I/ı/İ farkı yok');

-- Kontenjan
select throws_ok(
  $$insert into public.employees (firm_id, first_name, last_name, phone_last4)
    values ('00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Yılmaz', '4521')$$,
  'P0001', null, 'kontenjan doluyken çalışan eklenemez');
update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e002';
select lives_ok(
  $$insert into public.employees (id, firm_id, first_name, last_name, phone_last4)
    values ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Yılmaz', '4521')$$,
  'pasife alınan çalışan yer açar');
select throws_ok(
  $$update public.firms set quota = 1 where id = '00000000-0000-0000-0000-00000000f001'$$,
  'P0001', null, 'kontenjan aktif sayının altına indirilemez');

-- Çakışma görünümü
update public.firms set quota = 3 where id = '00000000-0000-0000-0000-00000000f001';
update public.employees set is_active = true where id = '00000000-0000-0000-0000-00000000e002';
select is((select count(*)::int from public.employee_login_conflicts where firm_id = '00000000-0000-0000-0000-00000000f001'), 1, 'aynı soyad + son 4 hane çakışma olarak görünür');
update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e002';

-- Kapanış saati ve servis günleri
select is(public.effective_cutoff('00000000-0000-0000-0000-00000000f001'), '10:30'::time, 'firmada saat yoksa tenant varsayılanı');
update public.firms set cutoff_time = '11:00' where id = '00000000-0000-0000-0000-00000000f001';
select is(public.effective_cutoff('00000000-0000-0000-0000-00000000f001'), '11:00'::time, 'firmaya özel kapanış saati');
select ok(public.is_service_day((select mon from t)), 'pazartesi varsayılan servis günü');
select ok(not public.is_service_day((select mon + 5 from t)), 'cumartesi varsayılan kapalı');
insert into public.service_days values ((select mon + 5 from t), true, 'Özel'), ((select mon + 1 from t), false, 'Kapalı');
select ok(public.is_service_day((select mon + 5 from t)), 'cumartesi takvimden açılabilir');
select ok(not public.is_service_day((select mon + 1 from t)), 'iş günü takvimden kapatılabilir');

-- Menü
-- Kurulum: yayındaki menüye kalem eklenir. #14'ün kapanış kilidi test saatine göre bugünü
-- kilitleyebileceği için kurulumda atlanır (yalnızca postgres; kilidin kendisini weekly_menu.test.sql sınar).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status)
  values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', (select mon from t), 'published');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b1', (select mon from t), (select c_main from t), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b1', (select mon from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-0000000000b1', (select mon from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003'),
  ('00000000-0000-0000-0000-0000000000b1', (select mon + 1 from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003');
select throws_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000b1', (select mon + 9 from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003')$$,
  'P0001', null, 'menü satırı hafta dışında olamaz');

-- Seçimler: bugün, bu haftanın menüsünden. Kapanış gün sonuna alınır ki test saatten bağımsız olsun.
update public.firms set cutoff_time = '23:59:59' where id = '00000000-0000-0000-0000-00000000f001';
-- Today's first cutoff may have passed (any active firm, seed included), which locks its service state (#151).
set local app.bypass_past_day = 'on';
insert into public.service_days values ((select today from t), true, 'Test')
  on conflict (day) do update set is_open = true;
reset app.bypass_past_day;
insert into public.weekly_menus (id, package_id, week_start, status)
  values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000a001', (select this_mon from t), 'published');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b2', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b2', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-0000000000b2', (select today from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003');
set local app.bypass_menu_lock = 'off';
select lives_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d001')$$,
  'yayındaki menüden seçim yapılır');
select is((select firm_id from public.selections where employee_id = '00000000-0000-0000-0000-00000000e001'),
  '00000000-0000-0000-0000-00000000f001'::uuid, 'seçimin firması çalışandan doldurulur');
select throws_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002')$$,
  '23505', null, 'aynı gün aynı kategoride ikinci seçim yok');
select lives_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002')
    on conflict (employee_id, day, category_id) do update set dish_id = excluded.dish_id$$,
  'seçim upsert ile değiştirilir');
select throws_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select today from t), (select c_main from t), '00000000-0000-0000-0000-00000000d004')
    on conflict (employee_id, day, category_id) do update set dish_id = excluded.dish_id$$,
  'P0001', null, 'menüde olmayan yemek seçilemez');
-- mon: iki hafta sonrası, servis günü, yayınlanmış menüde; yine de seçilemez
select throws_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select mon from t), (select c_main from t), '00000000-0000-0000-0000-00000000d001')$$,
  'P0001', 'Selection for this week is not open yet', 'a day of a later week cannot be chosen (preview only)');
select throws_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e002', (select today from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003')$$,
  'P0001', null, 'pasif çalışan seçim yapamaz');
-- Setup through maintenance: today's service state may already be locked (#151).
set local app.bypass_past_day = 'on';
update public.service_days set is_open = false where day = (select today from t);
reset app.bypass_past_day;
select throws_ok(
  $$insert into public.selections (employee_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-00000000e001', (select today from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003')$$,
  'P0001', 'This day is not a service day', 'a closed day cannot be chosen');

-- Raporlar (seçim kuralları burada konu değil; bakım atlatmasıyla eklenir)
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000000e001', (select mon from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-00000000e003', (select mon from t), (select c_main from t), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-00000000e003', (select mon from t), (select c_soup from t), '00000000-0000-0000-0000-00000000d003');
reset app.bypass_selection_rules;
-- The reports are catering admin only (#151).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000005a1', 'schema-admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-0000000005a1', 'catering_admin');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000005a1","role":"authenticated"}';
select is(
  (select portions::int from public.daily_portions((select mon from t)) where dish_id = '00000000-0000-0000-0000-00000000d002'),
  2, 'daily_portions yemek bazında sayar');
select is(
  (select selected_employees::int from public.firm_participation((select mon from t)) where firm_id = '00000000-0000-0000-0000-00000000f001'),
  2, 'firm_participation seçen çalışanı sayar');

select * from finish();
rollback;
