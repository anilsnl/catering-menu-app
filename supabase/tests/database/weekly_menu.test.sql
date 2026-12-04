-- #14 Haftalık menü: kapanış kilidi, yayınlama, önceki haftayı kopyalama, taslak menünün görünmemesi,
-- servis günleri. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak)
-- ---------------------------------------------------------------------------
create temp table k as
select
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date - 7 as past_mon,  -- tamamı geçmiş hafta
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 7 as next_mon,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 14 as far_mon,
  (select id from public.categories where key = 'soup') as c_soup,
  (select id from public.categories where key = 'main') as c_main;
grant select on k to public;

create temp table r (name text primary key, v jsonb);
grant all on r to public;

update public.tenant_settings set timezone = 'Europe/Istanbul', default_cutoff_time = '10:30' where id;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'yabanci@test.local', 'authenticated', 'authenticated');

-- P1: iki firma (09:00 ve varsayılan), P2: varsayılandan geç kapanan firma, P3: firmasız
insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}'),
  ('00000000-0000-0000-0000-00000000a002', '{"tr":"Premium"}'),
  ('00000000-0000-0000-0000-00000000a003', '{"tr":"Diyet"}');
insert into public.dishes (id, category_id, name_i18n, is_active) values
  ('00000000-0000-0000-0000-00000000d001', (select c_main from k), '{"tr":"Nohut"}', true),
  ('00000000-0000-0000-0000-00000000d002', (select c_main from k), '{"tr":"Karnıyarık"}', true),
  ('00000000-0000-0000-0000-00000000d003', (select c_soup from k), '{"tr":"Mercimek"}', true),
  ('00000000-0000-0000-0000-00000000d004', (select c_main from k), '{"tr":"Eski yemek"}', true);
insert into public.firms (id, name, slug, package_id, quota, cutoff_time, qr_token) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, '09:00', 'qr-aksoy'),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, null, 'qr-deniz'),
  ('00000000-0000-0000-0000-00000000f003', 'Nova Yazılım', 'test-nova', '00000000-0000-0000-0000-00000000a002', 10, '11:00', 'qr-nova');
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin', 'Yetkili');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873');

-- ---------------------------------------------------------------------------
-- Menünün değişmez olduğu an: en erken firma kapanışı ya da tenant varsayılanı
-- ---------------------------------------------------------------------------
select is(
  public.menu_edit_deadline('00000000-0000-0000-0000-00000000a001', (select far_mon from k)),
  ((select far_mon from k) + time '09:00') at time zone 'Europe/Istanbul',
  'paketin en erken kapanan firması belirler (09:00 < 10:30)');
select is(
  public.menu_edit_deadline('00000000-0000-0000-0000-00000000a002', (select far_mon from k)),
  ((select far_mon from k) + time '10:30') at time zone 'Europe/Istanbul',
  'firma varsayılandan geç kapansa da tenant varsayılanı geçerli (güvenli taraf)');
select is(
  public.menu_edit_deadline('00000000-0000-0000-0000-00000000a003', (select far_mon from k)),
  ((select far_mon from k) + time '10:30') at time zone 'Europe/Istanbul',
  'firması olmayan pakette tenant varsayılanı');
select is(
  (select count(*)::int from public.menu_day_deadlines('00000000-0000-0000-0000-00000000a001', (select far_mon from k))),
  7, 'menu_day_deadlines haftanın 7 gününü döner');

-- ---------------------------------------------------------------------------
-- Kapanış kilidi (catering admin olarak)
-- ---------------------------------------------------------------------------
-- Geçmiş hafta: taslakken kalem eklenir, sonra yayınlanır. Gelecek hafta yayında.
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', (select past_mon from k), 'draft'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000a001', (select far_mon from k), 'published'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000a002', (select past_mon from k), 'draft');
insert into public.menu_items (id, weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000000b1', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000000b1', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d002');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select lives_ok(
  $$update public.weekly_menus set status = 'published' where id = '00000000-0000-0000-0000-0000000000b1'$$,
  'taslak hafta geç de olsa yayınlanabilir');
select ok(
  (select published_at is not null from public.weekly_menus where id = '00000000-0000-0000-0000-0000000000b1'),
  'yayınlanınca published_at sunucuda yazılır');

select throws_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000b1', (select past_mon from k), (select c_soup from k), '00000000-0000-0000-0000-00000000d003')$$,
  'P0001', 'Bu günün kapanış saati geçti; yayındaki menü değiştirilemez',
  'yayındaki menüde kapanışı geçmiş güne ekleme yapılamaz');
select throws_ok(
  $$update public.menu_items set sort = 5 where id = '00000000-0000-0000-0000-0000000001a1'$$,
  'P0001', 'Bu günün kapanış saati geçti; yayındaki menü değiştirilemez',
  'kapanışı geçmiş gündeki kalemin sırası değiştirilemez');
select throws_ok(
  $$update public.menu_items set day = (select past_mon + 4 from k) where id = '00000000-0000-0000-0000-0000000001a1'$$,
  'P0001', 'Bu günün kapanış saati geçti; yayındaki menü değiştirilemez',
  'kapanışı geçmiş günden başka güne taşınamaz');
select throws_ok(
  $$delete from public.menu_items where id = '00000000-0000-0000-0000-0000000001a2'$$,
  'P0001', 'Bu günün kapanış saati geçti; yayındaki menü değiştirilemez',
  'kapanışı geçmiş günden kalem silinemez');
select throws_ok(
  $$update public.weekly_menus set status = 'draft' where id = '00000000-0000-0000-0000-0000000000b1'$$,
  'P0001', 'Kapanışı geçmiş günü olan yayındaki menü geri alınamaz',
  'kilitli günü olan hafta taslağa alınarak kilit aşılamaz');
select throws_ok(
  $$delete from public.weekly_menus where id = '00000000-0000-0000-0000-0000000000b1'$$,
  'P0001', 'Kapanışı geçmiş günü olan yayındaki menü geri alınamaz',
  'kilitli günü olan yayındaki hafta silinemez');

select lives_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000b3', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001')$$,
  'taslak menü serbest (geçmiş gün dahil)');
select lives_ok(
  $$insert into public.menu_items (id, weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000000b2', (select far_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001')$$,
  'yayındaki menüde kapanışı gelmemiş güne eklenir');
select lives_ok(
  $$update public.menu_items set day = (select far_mon + 1 from k) where id = '00000000-0000-0000-0000-0000000002a1'$$,
  'yayındaki menüde kapanışı gelmemiş günler arasında taşınır');
select lives_ok(
  $$delete from public.menu_items where id = '00000000-0000-0000-0000-0000000002a1'$$,
  'yayındaki menüde kapanışı gelmemiş günden silinir');

reset role;
select throws_ok(
  $$delete from public.menu_items where id = '00000000-0000-0000-0000-0000000001a2'$$,
  'P0001', null, 'postgres da bakım ayarı olmadan kilidi aşamaz');
set local app.bypass_menu_lock = 'on';
select lives_ok(
  $$update public.menu_items set sort = 1 where id = '00000000-0000-0000-0000-0000000001a2'$$,
  'bakım ayarıyla postgres kilidi aşar');
set local app.bypass_menu_lock = 'off';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
set local app.bypass_menu_lock = 'on';
select throws_ok(
  $$delete from public.menu_items where id = '00000000-0000-0000-0000-0000000001a2'$$,
  'P0001', null, 'API kullanıcısı bakım ayarıyla kilidi aşamaz');
set local app.bypass_menu_lock = 'off';

-- ---------------------------------------------------------------------------
-- Önceki haftayı kopyala
-- ---------------------------------------------------------------------------
reset role;
-- Kaynak: far_mon (P1). Pazartesi ana yemek + çorba, Salı pasifleşecek yemek, Çarşamba ana yemek.
-- Hedefte (far_mon + 7) Çarşamba kapalı.
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id, sort) values
  ('00000000-0000-0000-0000-0000000000b2', (select far_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001', 0),
  ('00000000-0000-0000-0000-0000000000b2', (select far_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d002', 1),
  ('00000000-0000-0000-0000-0000000000b2', (select far_mon from k), (select c_soup from k), '00000000-0000-0000-0000-00000000d003', 0),
  ('00000000-0000-0000-0000-0000000000b2', (select far_mon + 1 from k), (select c_main from k), '00000000-0000-0000-0000-00000000d004', 0),
  ('00000000-0000-0000-0000-0000000000b2', (select far_mon + 2 from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001', 0);
update public.dishes set is_active = false where id = '00000000-0000-0000-0000-00000000d004';
insert into public.service_days (day, is_open) values ((select far_mon + 9 from k), false)
  on conflict (day) do update set is_open = false;

set local role anon;
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k))$$,
  '42501', null, 'anon copy_week çağıramaz');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k))$$,
  '42501', null, 'firma yetkilisi copy_week çağıramaz');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k))$$,
  '42501', null, 'profili olmayan kullanıcı copy_week çağıramaz');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 8 from k))$$,
  'P0001', null, 'hedef pazartesi olmalı');
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a003', (select far_mon from k), (select far_mon + 7 from k))$$,
  'P0001', 'Kopyalanacak menü yok', 'kaynak hafta boşsa kopyalanmaz');

insert into r values ('copy', public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k)));
select is(
  (select v - 'weekly_menu_id' from r where name = 'copy'),
  '{"copied": 3, "skipped_inactive": 1, "skipped_closed": 1}'::jsonb,
  'aktif yemekler kopyalanır; pasif yemek ve hedefte kapalı gün atlanır');
select results_eq(
  $$select mi.day - (select far_mon + 7 from k), mi.category_id::int, mi.dish_id, mi.sort::int
    from public.menu_items mi join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = '00000000-0000-0000-0000-00000000a001' and wm.week_start = (select far_mon + 7 from k)
    order by 1, 2, 4$$,
  $$values
    (0, (select c_soup from k)::int, '00000000-0000-0000-0000-00000000d003'::uuid, 0),
    (0, (select c_main from k)::int, '00000000-0000-0000-0000-00000000d001'::uuid, 0),
    (0, (select c_main from k)::int, '00000000-0000-0000-0000-00000000d002'::uuid, 1)$$,
  'kalemler aynı gün, kategori ve sırayla hedef haftaya taşınır');
select is(
  (select status from public.weekly_menus where package_id = '00000000-0000-0000-0000-00000000a001' and week_start = (select far_mon + 7 from k)),
  'draft', 'hedef hafta taslak olarak oluşur');
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k))$$,
  'P0001', 'Hedef hafta boş değil', 'dolu haftaya kopyalanmaz');
update public.weekly_menus set status = 'published'
  where package_id = '00000000-0000-0000-0000-00000000a001' and week_start = (select far_mon + 7 from k);
select throws_ok(
  $$select public.copy_week('00000000-0000-0000-0000-00000000a001', (select far_mon from k), (select far_mon + 7 from k))$$,
  'P0001', 'Hedef hafta yayında', 'yayındaki haftaya kopyalanmaz');

-- ---------------------------------------------------------------------------
-- Çalışan uygulaması: taslak görünmez, kapalı gün seçilemez, açılan Cumartesi görünür
-- ---------------------------------------------------------------------------
reset role;
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-00000000a001', (select next_mon from k), 'draft');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b4', (select next_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b4', (select next_mon from k), (select c_soup from k), '00000000-0000-0000-0000-00000000d003');
insert into public.service_days (day, is_open) values
  ((select far_mon + 5 from k), true),
  ((select far_mon + 2 from k), false)
  on conflict (day) do update set is_open = excluded.is_open;

set local role anon;
insert into r values ('login', public.employee_login('test-aksoy', 'qr-aksoy', 'Kaya', '0873'));
insert into r values
  ('draft_week', public.employee_week((select v ->> 'token' from r where name = 'login'), (select next_mon from k))),
  ('far_week', public.employee_week((select v ->> 'token' from r where name = 'login'), (select far_mon from k)));
insert into r values
  ('closed_select', public.employee_select((select v ->> 'token' from r where name = 'login'), (select far_mon + 2 from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'));

select is(
  (select sum(jsonb_array_length(d -> 'items'))::int from r, jsonb_array_elements(v -> 'days') d where name = 'draft_week'),
  0, 'taslak menü çalışan uygulamasında görünmez');
select is(
  (select (d ->> 'is_open')::boolean from r, jsonb_array_elements(v -> 'days') d
   where name = 'far_week' and d ->> 'day' = (select (far_mon + 5)::text from k)),
  true, 'açılan Cumartesi çalışan uygulamasında açık gün');
select is(
  (select (d ->> 'is_open')::boolean from r, jsonb_array_elements(v -> 'days') d
   where name = 'far_week' and d ->> 'day' = (select (far_mon + 2)::text from k)),
  false, 'kapatılan gün çalışan uygulamasında kapalı');
select is((select v from r where name = 'closed_select'), '{"ok":false,"error":"closed_day"}'::jsonb,
  'kapatılan günde seçim yapılamaz');

reset role;
update public.weekly_menus set status = 'published' where id = '00000000-0000-0000-0000-0000000000b4';
set local role anon;
insert into r values ('published_week', public.employee_week((select v ->> 'token' from r where name = 'login'), (select next_mon from k)));
select is(
  (select sum(jsonb_array_length(d -> 'items'))::int from r, jsonb_array_elements(v -> 'days') d where name = 'published_week'),
  2, 'yayınlanınca görünür');

-- ---------------------------------------------------------------------------
-- Yetki: firma yetkilisi menü yazamaz, kapanış hesabını okuyabilir ama anon okuyamaz
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000b4', (select next_mon + 1 from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001')$$,
  '42501', null, 'firma yetkilisi menüye kalem ekleyemez');
reset role;
set local role anon;
select throws_ok(
  $$select * from public.menu_day_deadlines('00000000-0000-0000-0000-00000000a001', (select far_mon from k))$$,
  '42501', null, 'anon kapanış hesabını çağıramaz');

-- ---------------------------------------------------------------------------
-- Firması olmayan paket silinince (#13) yayındaki geçmiş haftası kilide takılmaz
-- ---------------------------------------------------------------------------
reset role;
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-00000000a003', (select past_mon from k), 'draft');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b9', (select past_mon from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001');
update public.weekly_menus set status = 'published' where id = '00000000-0000-0000-0000-0000000000b9';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$delete from public.packages where id = '00000000-0000-0000-0000-00000000a003'$$,
  'firması olmayan paket, yayındaki geçmiş haftasıyla birlikte silinebilir');
select is(
  (select count(*)::int from public.weekly_menus where id = '00000000-0000-0000-0000-0000000000b9'),
  0, 'paketin haftası da silindi (cascade)');

reset role;
select * from finish();
rollback;
