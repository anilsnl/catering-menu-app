-- #13 paketler: kullanımdaki paket silinemez (sunucu kuralı); firması kalmayan paket silinince
-- haftalık menüleri gider ama seçimler, aylık mutabakat ve günlük porsiyonlar değişmez
-- (seçimler menüye değil firma/gün/yemeğe bağlıdır). Bu yüzden silme yerine pasife alma gerekmez.
-- Çalıştırma: `npx supabase test db` (CI).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak). A: firmanın önceki paketi, B: taşındığı paket.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000013a1', 'paket-admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000013a1', 'catering_admin');

insert into public.packages (id, name_i18n) values
  ('00000000-0000-0000-0000-00000013a00a', '{"tr":"Eski paket"}'),
  ('00000000-0000-0000-0000-00000013a00b', '{"tr":"Yeni paket"}');
insert into public.package_rules (package_id, category_id, option_count)
select '00000000-0000-0000-0000-00000013a00a', id, 2 from public.categories;
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000013d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000013f001', 'Paket Test Firması', 'test-paket-firma',
   '00000000-0000-0000-0000-00000013a00a', 10);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000013e001', '00000000-0000-0000-0000-00000013f001', 'Ali', 'Paket', '1313');

-- Geçmişte yayınlanmış menü (5 Ocak 2026 Pazartesi) ve o günkü seçim
-- #14'ün kapanış kilidi kurulumda atlanır (yalnızca postgres; #14 yokken ayar etkisizdir).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status, published_at) values
  ('00000000-0000-0000-0000-00000013b001', '00000000-0000-0000-0000-00000013a00a', '2026-01-05', 'published', now());
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000013b001', '2026-01-05',
   (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000013d001');
set local app.bypass_menu_lock = 'off';
-- Seçim kurallardan bağımsız eklenir (kuralları schema.test.sql sınar)
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000013e001', '2026-01-05',
   (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000013d001');
reset app.bypass_selection_rules;

-- ---------------------------------------------------------------------------
-- Catering admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000013a1","role":"authenticated"}';

select throws_ok(
  $$delete from public.packages where id = '00000000-0000-0000-0000-00000013a00a'$$,
  '23503', null,
  'firması olan paket silinemez (firms.package_id on delete restrict)');
select isnt_empty(
  $$select 1 from public.packages where id = '00000000-0000-0000-0000-00000013a00a'$$,
  'reddedilen silmeden sonra paket yerinde');

select results_eq(
  $$select selected_employees from public.monthly_reconciliation('00000000-0000-0000-0000-00000013f001', '2026-01-01')
    where day = '2026-01-05'$$,
  $$values (1::bigint)$$,
  'önce: mutabakatta 5 Ocak için 1 kişi');

-- Firma başka pakete taşınır (Firmalar ekranı, #15); eski paketin firması kalmaz
update public.firms set package_id = '00000000-0000-0000-0000-00000013a00b'
where id = '00000000-0000-0000-0000-00000013f001';

select lives_ok(
  $$delete from public.packages where id = '00000000-0000-0000-0000-00000013a00a'$$,
  'firması kalmayan paket silinir');
select is_empty(
  $$select 1 from public.weekly_menus where package_id = '00000000-0000-0000-0000-00000013a00a'$$,
  'paketin haftalık menüleri de silinir (cascade)');
select is_empty(
  $$select 1 from public.package_rules where package_id = '00000000-0000-0000-0000-00000013a00a'$$,
  'paketin kuralları da silinir (cascade)');
select is(
  (select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000013e001'),
  1,
  'çalışanın geçmiş seçimi kalır');
select results_eq(
  $$select selected_employees from public.monthly_reconciliation('00000000-0000-0000-0000-00000013f001', '2026-01-01')
    where day = '2026-01-05'$$,
  $$values (1::bigint)$$,
  'sonra: aylık mutabakat değişmez');
select results_eq(
  $$select portions from public.daily_portions('2026-01-05') where dish_id = '00000000-0000-0000-0000-00000013d001'$$,
  $$values (1::bigint)$$,
  'sonra: günlük porsiyon raporu değişmez');

reset role;

select * from finish();
rollback;
