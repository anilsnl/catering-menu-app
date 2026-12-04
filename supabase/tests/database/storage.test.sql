-- #8 görsel depolama: bucket'lar, storage.objects yetkileri, firma logosu, kullanılmayan görseller.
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
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001'),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.dishes (category_id, name_i18n, image_path) values
  ((select id from public.categories where key = 'main'), '{"tr":"Nohut"}', 'kullanilan');

select results_eq(
  $$select id, public from storage.buckets where id in ('dishes', 'packages', 'landing', 'brand', 'firm-logos') order by id$$,
  $$values ('brand', true), ('dishes', true), ('firm-logos', true), ('landing', true), ('packages', true)$$,
  'beş bucket var ve herkese açık (CDN üzerinden okunur)');
select is(
  (select allowed_mime_types from storage.buckets where id = 'firm-logos'),
  array['image/webp', 'image/png'],
  'firma logosunda SVG yok (yetkili yükler; betik taşıyabilir)');

-- Catering admin
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('dishes', 'kullanilan/400.webp'), ('dishes', 'yetim/400.webp')$$,
  'admin yemek görseli yükler');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('firm-logos', '00000000-0000-0000-0000-00000000f002/abc/400.webp')$$,
  'admin her firmanın logosunu yükler');
select results_eq(
  $$select bucket_id, image_key from public.unused_images()$$,
  $$values ('dishes'::text, 'yetim'::text), ('firm-logos', '00000000-0000-0000-0000-00000000f002/abc')$$,
  'kullanılmayan görseller listelenir (yemekte kayıtlı olan hariç)');

-- Firma yetkilisi
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('dishes', 'baska/400.webp')$$,
  '42501', null, 'yetkili yemek görseli yükleyemez');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('firm-logos', '00000000-0000-0000-0000-00000000f001/def/400.webp')$$,
  'yetkili kendi firmasının logosunu yükler');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('firm-logos', '00000000-0000-0000-0000-00000000f002/xyz/400.webp')$$,
  '42501', null, 'yetkili başka firmanın klasörüne yükleyemez');
select lives_ok(
  $$select public.set_firm_logo('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f001/def')$$,
  'yetkili kendi firmasının logosunu seçer');
select throws_ok(
  $$select public.set_firm_logo('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000f002/abc')$$,
  '42501', null, 'yetkili başka firmanın logosunu değiştiremez');

-- Anonim
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('dishes', 'anon/400.webp')$$,
  '42501', null, 'anonim yükleme yapamaz');

reset role;
select is(
  (select logo_path from public.firms where id = '00000000-0000-0000-0000-00000000f001'),
  '00000000-0000-0000-0000-00000000f001/def',
  'firma logosu kaydedildi');

select * from finish();
rollback;
