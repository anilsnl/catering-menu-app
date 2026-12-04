-- #6 roller ve RLS. Çalıştırma: `npx supabase test db` (CI: #9).
-- Roller: anon, oturum açmış ama profili olmayan kullanıcı, firma yetkilisi, catering admin.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak)
-- ---------------------------------------------------------------------------
-- Kullanıcılar: ...a1 catering admin, ...b1 Aksoy yetkilisi, ...c1 profili olmayan kullanıcı
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'yabanci@test.local', 'authenticated', 'authenticated');

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin', 'Yetkili');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f002', 'Zeynep', 'Ak', '1122');

-- Seçimler kurallardan bağımsız eklenir (kuralları schema.test.sql sınar).
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000000e001', '2026-01-05', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-00000000e002', '2026-01-05', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001');
reset app.bypass_selection_rules;

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is_empty('select 1 from public.firms', 'anon: firmaları göremez');
select is_empty('select 1 from public.employees', 'anon: çalışanları göremez');
select is_empty('select 1 from public.dishes', 'anon: yemek tablosunu doğrudan okuyamaz');
select throws_ok('select app.is_catering_admin()', '42501', null, 'anon: app yardımcılarını çağıramaz');
select is(
  (public.landing_content() -> 'clients'),
  '[]'::jsonb,
  'anon: landing_content firma listesini izin yokken boş döner');
select ok(
  public.landing_content() ? 'settings' and public.landing_content() ? 'featured',
  'anon: landing_content yayın içeriğini döner');

-- ---------------------------------------------------------------------------
-- Oturum açmış, profili olmayan kullanıcı
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';

select is_empty('select 1 from public.firms', 'profilsiz: firma göremez');
select is_empty('select 1 from public.employees', 'profilsiz: çalışan göremez');
select isnt_empty('select 1 from public.categories', 'profilsiz: kategorileri okuyabilir');
select throws_ok(
  $$insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-0000000000c1', 'catering_admin')$$,
  '42501', null, 'profilsiz: kendine admin profili açamaz');

-- ---------------------------------------------------------------------------
-- Firma yetkilisi (Aksoy)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

select results_eq('select slug from public.firms', $$values ('test-aksoy')$$, 'yetkili: yalnızca kendi firmasını görür');
select results_eq(
  'select id from public.employees',
  $$values ('00000000-0000-0000-0000-00000000e001'::uuid)$$,
  'yetkili: yalnızca kendi çalışanlarını görür');
select results_eq(
  'select employee_id from public.selections',
  $$values ('00000000-0000-0000-0000-00000000e001'::uuid)$$,
  'yetkili: yalnızca kendi firmasının seçimlerini görür');
select results_eq(
  'select user_id from public.profiles',
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid)$$,
  'yetkili: yalnızca kendi profilini görür');

select lives_ok(
  $$insert into public.employees (id, firm_id, first_name, last_name, phone_last4)
    values ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Yılmaz', '4521')$$,
  'yetkili: kendi firmasına çalışan ekler');
select throws_ok(
  $$insert into public.employees (firm_id, first_name, last_name, phone_last4)
    values ('00000000-0000-0000-0000-00000000f002', 'Ali', 'Veli', '9999')$$,
  '42501', null, 'yetkili: başka firmaya çalışan ekleyemez');
select lives_ok(
  $$update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e003'$$,
  'yetkili: kendi çalışanını pasife alır');
select throws_ok(
  $$update public.employees set firm_id = '00000000-0000-0000-0000-00000000f002' where id = '00000000-0000-0000-0000-00000000e001'$$,
  '42501', null, 'yetkili: çalışanı başka firmaya taşıyamaz');

-- Görünmeyen ya da yetkisiz satırlarda update/delete hata vermez, 0 satır etkiler; sonuç admin olarak doğrulanır.
update public.employees set last_name = 'Degisti' where id = '00000000-0000-0000-0000-00000000e002';
delete from public.employees where id = '00000000-0000-0000-0000-00000000e001';
update public.firms set quota = 999 where id = '00000000-0000-0000-0000-00000000f001';
update public.tenant_settings set login_max_attempts = 50;

select throws_ok(
  $$update public.profiles set role = 'catering_admin' where user_id = '00000000-0000-0000-0000-0000000000b1'$$,
  '42501', null, 'yetkili: profiline doğrudan yazamaz (#70)');
select ok(not app.is_catering_admin(), 'yetkili: kendini admin yapamaz');
select throws_ok(
  $$insert into public.dishes (category_id, name_i18n) values ((select id from public.categories where key = 'main'), '{"tr":"X"}')$$,
  '42501', null, 'yetkili: yemek ekleyemez');
select throws_ok(
  $$insert into public.firm_admins (user_id, firm_id) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f002')$$,
  '42501', null, 'yetkili: kendini başka firmaya bağlayamaz');

reset role;
select is((select last_name from public.employees where id = '00000000-0000-0000-0000-00000000e002'), 'Ak', 'yetkili: başka firmanın çalışanını değiştiremez');
select is((select count(*)::int from public.employees where id = '00000000-0000-0000-0000-00000000e001'), 1, 'yetkili: çalışan silemez');
select is((select quota from public.firms where id = '00000000-0000-0000-0000-00000000f001'), 10, 'yetkili: kontenjanı değiştiremez');
select isnt((select login_max_attempts from public.tenant_settings limit 1), 50::smallint, 'yetkili: tenant ayarlarını değiştiremez');

-- ---------------------------------------------------------------------------
-- Catering admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select ok(app.is_catering_admin(), 'admin: is_catering_admin doğru');
select is((select count(*)::int from public.firms where id in ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f002')), 2, 'admin: bütün firmaları görür');
select lives_ok(
  $$insert into public.dishes (category_id, name_i18n) values ((select id from public.categories where key = 'main'), '{"tr":"Kuru fasulye"}')$$,
  'admin: yemek ekler');
select lives_ok(
  $$update public.firms set quota = 20 where id = '00000000-0000-0000-0000-00000000f002'$$,
  'admin: kontenjanı değiştirir');

reset role;

select * from finish();
rollback;
