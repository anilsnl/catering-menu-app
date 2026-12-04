-- #12 yemek kütüphanesi: son menü görünümü ve pasif yemek kuralı.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000000d002', (select id from public.categories where key = 'main'), '{"tr":"Kuru fasulye"}'),
  ('00000000-0000-0000-0000-00000000d003', (select id from public.categories where key = 'main'), '{"tr":"Etli taze fasulye"}');
-- İki hafta: geçmiş (2026-01-05) ve sonraki (2026-01-12)
-- Kurulum: geçmiş haftaya yayındaki menü. #14'ün kapanış kilidi kurulumda atlanır (yalnızca postgres;
-- kilidin kendisini weekly_menu.test.sql sınar). #14 yokken ayar etkisizdir.
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000a001', '2026-01-05', 'published'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000a001', '2026-01-12', 'draft');
insert into public.menu_items (id, weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-0000000000e1', '2026-01-05', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-0000000000e1', '2026-01-07', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-0000000000e1', '2026-01-06', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d002');
set local app.bypass_menu_lock = 'off';

-- ---------------------------------------------------------------------------
-- Catering admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select results_eq(
  $$select dish_id, last_day from public.dish_last_used
    where dish_id::text like '00000000-0000-0000-0000-00000000d00%' order by dish_id$$,
  $$values ('00000000-0000-0000-0000-00000000d001'::uuid, '2026-01-07'::date),
           ('00000000-0000-0000-0000-00000000d002'::uuid, '2026-01-06'::date)$$,
  'admin: her yemeğin son menü günü');

select lives_ok(
  $$update public.dishes set is_active = false where id = '00000000-0000-0000-0000-00000000d002'$$,
  'admin: menüde kullanılmış yemeği pasife alır (silmeden)');
select is(
  (select count(*)::int from public.menu_items where dish_id = '00000000-0000-0000-0000-00000000d002'),
  1,
  'pasif yemek geçmiş menüde kalır');
select is(
  (select last_day from public.dish_last_used where dish_id = '00000000-0000-0000-0000-00000000d002'),
  '2026-01-06'::date,
  'pasif yemeğin son menü günü görünür');

select throws_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000e2', '2026-01-12', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d002')$$,
  'P0001', 'Pasif yemek menüye eklenemez',
  'pasif yemek menüye eklenemez');
-- Geçmiş haftanın satırları: #14'ün kapanış kilidi API kullanıcısına zaten kapalı; burada yalnızca
-- pasif yemek kuralı sınanır (postgres + kilit atlatması, trigger'lar yine çalışır).
reset role;
set local app.bypass_menu_lock = 'on';
select throws_ok(
  $$update public.menu_items set dish_id = '00000000-0000-0000-0000-00000000d002'
    where id = '00000000-0000-0000-0000-000000000101'$$,
  'P0001', 'Pasif yemek menüye eklenemez',
  'menü satırındaki yemek pasif yemekle değiştirilemez');
select lives_ok(
  $$update public.menu_items set sort = 3 where id = '00000000-0000-0000-0000-000000000103'$$,
  'pasif yemeğin geçmiş satırı başka alanlarda güncellenebilir');
set local app.bypass_menu_lock = 'off';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000e2', '2026-01-12', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d003')$$,
  'aktif yemek menüye eklenir');
update public.dishes set is_active = true where id = '00000000-0000-0000-0000-00000000d002';
select lives_ok(
  $$insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
    values ('00000000-0000-0000-0000-0000000000e2', '2026-01-13', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d002')$$,
  'yeniden aktifleşen yemek menüye eklenir');

-- ---------------------------------------------------------------------------
-- Firma yetkilisi ve anonim
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is_empty('select 1 from public.dish_last_used', 'yetkili: son menü görünümünde satır görmez');

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok('select 1 from public.dish_last_used', '42501', null, 'anon: son menü görünümünü okuyamaz');

reset role;
select ok(
  not has_function_privilege('authenticated', 'public.ensure_menu_dish_active()', 'execute'),
  'trigger fonksiyonu API rollerine açık değil');

select * from finish();
rollback;
