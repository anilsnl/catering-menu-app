-- #70 Yönetici ve yetkili yönetimi: birden fazla catering yöneticisi, firma başına birden fazla
-- yetkili, bir kişinin birden fazla firması; son yönetici koruması, RLS etkisi, kayıt.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak)
-- a1, a2: catering yöneticisi · b1: F1 ve F2 yetkilisi · b2: F1 yetkilisi · c1: hesabı var, yetkisi yok
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin1@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000a2', 'admin2@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b1', 'coklu@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b2', 'tekli@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000c1', 'Eski@Test.local', 'authenticated', 'authenticated', '{"full_name":"Cem Eski"}');

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, qr_token) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, 'qr-aksoy'),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, 'qr-deniz'),
  ('00000000-0000-0000-0000-00000000f003', 'Nova Yazılım', 'test-nova', '00000000-0000-0000-0000-00000000a001', 10, 'qr-nova');
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin', 'Admin Bir'),
  ('00000000-0000-0000-0000-0000000000a2', 'catering_admin', 'Admin İki'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin', 'Çoklu Yetkili'),
  ('00000000-0000-0000-0000-0000000000b2', 'firm_admin', 'Tekli Yetkili');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f002'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f002', 'Ayşe', 'Ak', '1111');

select throws_ok(
  $$insert into public.firm_admins (user_id, firm_id) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000f003')$$,
  'P0001', 'Firma bağı yalnızca firma yetkilisine kurulur',
  'catering yöneticisine firma bağı kurulmaz');

-- ---------------------------------------------------------------------------
-- Birden fazla firmanın yetkilisi tek girişle iki firmayı görür
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from public.firms), 2, 'çoklu yetkili: iki firmasını görür');
select is((select count(*)::int from public.employees), 2, 'çoklu yetkili: iki firmanın çalışanlarını görür');

-- Firma yetkilisi yönetim fonksiyonlarını çağıramaz
select throws_ok($$select * from public.admin_users()$$, '42501', null, 'yetkili: kullanıcı listesini göremez');
select throws_ok(
  $$select public.grant_admin('tekli@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000f002')$$,
  '42501', null, 'yetkili: kendi firmasına bile yetkili ekleyemez (open-questions 18)');
select throws_ok(
  $$select public.revoke_firm_admin('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000f001')$$,
  '42501', null, 'yetkili: başka yetkiliyi çıkaramaz');
select throws_ok(
  $$select public.remove_admin('00000000-0000-0000-0000-0000000000b2')$$,
  '42501', null, 'yetkili: kullanıcı kaldıramaz');
select throws_ok(
  $$select public.register_invited_admin('00000000-0000-0000-0000-0000000000c1', 'catering_admin', 'X', null, '00000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'yetkili: davet kaydı fonksiyonu kapalı');

reset role;
set local role anon;
select throws_ok($$select * from public.admin_users()$$, '42501', null, 'anon: kullanıcı listesini göremez');
select throws_ok(
  $$select public.grant_admin('x@test.local', 'catering_admin')$$,
  '42501', null, 'anon: yetki veremez');

-- ---------------------------------------------------------------------------
-- Catering yöneticisi: liste ve doğrudan yazma kapalı
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is((select count(*)::int from public.admin_users()), 4, 'liste: profili olan dört kullanıcı');
select is(
  (select firm_ids from public.admin_users() where user_id = '00000000-0000-0000-0000-0000000000b1'),
  array['00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f002']::uuid[],
  'liste: kişinin firmaları');
select is(
  (select email || ' ' || pending::text from public.admin_users() where user_id = '00000000-0000-0000-0000-0000000000a2'),
  'admin2@test.local true', 'liste: e-posta ve henüz giriş yapmadı bilgisi');
select throws_ok(
  $$insert into public.firm_admins (user_id, firm_id) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000f002')$$,
  '42501', null, 'admin: firma bağını doğrudan yazamaz, RPC kullanır');
select throws_ok(
  $$delete from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'admin: profili doğrudan silemez, RPC kullanır');

-- ---------------------------------------------------------------------------
-- grant_admin
-- ---------------------------------------------------------------------------
select is(
  public.grant_admin('TEKLI@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000f002') ->> 'status',
  'linked', 'var olan yetkili başka firmaya bağlanır (e-posta büyük/küçük harf duyarsız)');
select throws_ok(
  $$select public.grant_admin('tekli@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000f002')$$,
  'P0001', 'Kişi bu firmada zaten yetkili', 'aynı firmaya ikinci kez bağlanmaz');
select throws_ok(
  $$select public.grant_admin('admin2@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000f001')$$,
  'P0001', 'Kişi zaten catering yöneticisi', 'catering yöneticisi firma yetkilisi yapılmaz (zaten hepsini görür)');
select throws_ok(
  $$select public.grant_admin('admin2@test.local', 'catering_admin')$$,
  'P0001', 'Kişi zaten catering yöneticisi', 'catering yöneticisi tekrar eklenmez');
select throws_ok(
  $$select public.grant_admin('coklu@test.local', 'catering_admin')$$,
  'P0001', 'Kişi firma yetkilisi; önce yetkisi kaldırılmalı', 'rol çakışması açıkça reddedilir');
select is(
  public.grant_admin('yeni@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000f001'),
  '{"status":"invite_required"}'::jsonb, 'hesabı olmayan kişi için davet gerekir');
select is(
  public.grant_admin(' eski@test.local ', 'firm_admin', '00000000-0000-0000-0000-00000000f003') ->> 'status',
  'restored', 'yetkisi olmayan hesap yeniden açılır');
select throws_ok(
  $$select public.grant_admin('gecersiz', 'firm_admin', '00000000-0000-0000-0000-00000000f001')$$,
  'P0001', 'Geçersiz giriş', 'geçersiz e-posta');
select throws_ok(
  $$select public.grant_admin('a@test.local', 'firm_admin')$$,
  'P0001', 'Geçersiz giriş', 'firma yetkilisi firmasız eklenmez');
select throws_ok(
  $$select public.grant_admin('a@test.local', null)$$,
  'P0001', 'Geçersiz giriş', 'rol boş olamaz');
select throws_ok(
  $$select public.grant_admin('a@test.local', 'catering_admin', '00000000-0000-0000-0000-00000000f001')$$,
  'P0001', 'Geçersiz giriş', 'catering yöneticisine firma verilmez');
select throws_ok(
  $$select public.grant_admin('a@test.local', 'firm_admin', '00000000-0000-0000-0000-00000000ffff')$$,
  'P0001', 'Firma yok', 'olmayan firma');

reset role;
select is((select count(*)::int from auth.users), 5, 'var olan hesabı eklemek yeni hesap (davet) açmaz');
select is(
  (select role || ' ' || full_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000c1'),
  'firm_admin Cem Eski', 'yeniden açılan profil adını hesap bilgisinden alır');
select is(
  (select actor::text || ' ' || action || ' ' || (changes -> 'firm_id' ->> 'new')
   from public.settings_audit
   where table_name = 'firm_admins' and row_key = '00000000-0000-0000-0000-0000000000b2'
   order by id desc limit 1),
  '00000000-0000-0000-0000-0000000000a1 insert 00000000-0000-0000-0000-00000000f002',
  'kayıt: kim, kimi, hangi firmaya ekledi');

-- ---------------------------------------------------------------------------
-- revoke_firm_admin: çıkarılan yetkili o firmayı hemen göremez, diğer yetkili etkilenmez
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$select public.revoke_firm_admin('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001')$$,
  'yetkili bir firmadan çıkarılır');
select throws_ok(
  $$select public.revoke_firm_admin('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001')$$,
  'P0001', 'Kişi bu firmada yetkili değil', 'olmayan bağ kaldırılamaz');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is(
  (select array_agg(id order by id) from public.employees),
  array['00000000-0000-0000-0000-00000000e002']::uuid[],
  'çıkarılan yetkili o firmanın çalışanlarını bir sonraki istekte göremez, öbür firması durur');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from public.employees where firm_id = '00000000-0000-0000-0000-00000000f001'),
  1, 'aynı firmanın diğer yetkilisi etkilenmez');

-- ---------------------------------------------------------------------------
-- remove_admin ve son yönetici koruması
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$select public.remove_admin('00000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'Kendi yöneticiliğini kaldıramazsın', 'kişi kendini kaldıramaz');
select lives_ok(
  $$select public.remove_admin('00000000-0000-0000-0000-0000000000a2')$$,
  'iki catering yöneticisinden biri kaldırılır');
select lives_ok(
  $$select public.remove_admin('00000000-0000-0000-0000-0000000000b1')$$,
  'firma yetkilisi tamamen kaldırılır');
select throws_ok(
  $$select public.remove_admin('00000000-0000-0000-0000-0000000000b1')$$,
  'P0001', 'Kullanıcı yok', 'olmayan kullanıcı kaldırılamaz');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok(not app.is_catering_admin(), 'kaldırılan catering yöneticisi bir sonraki istekte yetkisiz');
select is_empty('select 1 from public.firms', 'kaldırılan catering yöneticisi firma göremez');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is_empty('select 1 from public.employees', 'kaldırılan yetkili hiçbir çalışanı göremez');

reset role;
select throws_ok(
  $$delete from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  'P0001', 'Son catering yöneticisi kaldırılamaz', 'son catering yöneticisi silinemez');
select throws_ok(
  $$update public.profiles set role = 'firm_admin' where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  'P0001', 'Son catering yöneticisi kaldırılamaz', 'son catering yöneticisinin rolü düşürülemez');
select throws_ok(
  $$delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1'$$,
  'P0001', 'Son catering yöneticisi kaldırılamaz', 'hesap silinse de son yönetici korunur (cascade)');

-- ---------------------------------------------------------------------------
-- Davet kaydı (Edge Function, service_role): daveti yapan kayıtta görünür
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'davet@test.local', 'authenticated', 'authenticated');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select throws_ok(
  $$select public.register_invited_admin('00000000-0000-0000-0000-0000000000d1', 'firm_admin', 'Davetli', '00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000b2')$$,
  '42501', null, 'davet eden catering yöneticisi olmalı');
select lives_ok(
  $$select public.register_invited_admin('00000000-0000-0000-0000-0000000000d1', 'firm_admin', 'Davetli', '00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000a1')$$,
  'davet edilen yetkilinin profili ve firma bağı tek işlemde yazılır');
reset role;
select is(
  (select array_agg(actor::text || ' ' || table_name order by id)
   from public.settings_audit where row_key = '00000000-0000-0000-0000-0000000000d1'),
  array['00000000-0000-0000-0000-0000000000a1 profiles', '00000000-0000-0000-0000-0000000000a1 firm_admins'],
  'kayıt: davet eden yönetici, profil ve firma bağı');

select * from finish();
rollback;
