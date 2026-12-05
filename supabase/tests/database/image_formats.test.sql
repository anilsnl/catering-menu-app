-- #73 WebP üretemeyen tarayıcı (Safari) için yedek biçim: fotoğraf bucket'ları JPEG kabul eder,
-- biçim anahtarın sonunda (`<hash>-jpg`, `<hash>-png`); anahtar yine klasördür.
-- Çalıştırma: `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

select results_eq(
  $$select id, allowed_mime_types from storage.buckets
    where id in ('dishes', 'packages', 'landing', 'brand', 'firm-logos') order by id$$,
  $$values
    ('brand', array['image/webp', 'image/png', 'image/svg+xml']),
    ('dishes', array['image/webp', 'image/jpeg']),
    ('firm-logos', array['image/webp', 'image/png']),
    ('landing', array['image/webp', 'image/jpeg']),
    ('packages', array['image/webp', 'image/jpeg'])$$,
  'fotoğraf bucket''ları WebP + JPEG; logo ve marka saydamlık için PNG (JPEG yok)');
select results_eq(
  $$select id, file_size_limit from storage.buckets
    where id in ('dishes', 'packages', 'landing', 'brand', 'firm-logos') order by id$$,
  $$values ('brand', 1048576::bigint), ('dishes', 1048576), ('firm-logos', 524288), ('landing', 2097152), ('packages', 1048576)$$,
  'dosya sınırları değişmedi (istemcideki BUCKET_RULES ile aynı)');
select is(
  (select array_agg(distinct a) from storage.buckets b, unnest(b.allowed_mime_types) a),
  array['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'],
  'başka tür eklenmedi');

-- Yedek biçimli anahtar mevcut kurallarla çalışır
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'catering_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001');
insert into public.dishes (category_id, name_i18n, image_path) values
  ((select id from public.categories where key = 'main'), '{"tr":"Nohut"}', '0123456789abcdef0123456789abcdef-jpg');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values
    ('dishes', '0123456789abcdef0123456789abcdef-jpg/400.jpg'),
    ('dishes', '0123456789abcdef0123456789abcdef-jpg/800.jpg'),
    ('dishes', 'fedcba9876543210fedcba9876543210-jpg/400.jpg'),
    ('firm-logos', '00000000-0000-0000-0000-00000000f001/aaaabbbbccccddddeeeeffff00001111-png/400.png')$$,
  'admin JPEG ve PNG yedek biçimli görsel yükler');
select results_eq(
  $$select bucket_id, image_key, objects from public.unused_images() order by 1, 2$$,
  $$values ('dishes'::text, 'fedcba9876543210fedcba9876543210-jpg'::text, 1::bigint),
           ('firm-logos', '00000000-0000-0000-0000-00000000f001/aaaabbbbccccddddeeeeffff00001111-png', 1)$$,
  'kullanılmayan görseller: biçim ekli anahtar klasör olarak eşleşir (kayıtlı olan listelenmez)');
select lives_ok(
  $$select public.set_firm_logo('00000000-0000-0000-0000-00000000f001',
      '00000000-0000-0000-0000-00000000f001/aaaabbbbccccddddeeeeffff00001111-png')$$,
  'firma logosu PNG yedek biçimli anahtarla seçilir');

reset role;
select is(
  (select logo_path from public.firms where id = '00000000-0000-0000-0000-00000000f001'),
  '00000000-0000-0000-0000-00000000f001/aaaabbbbccccddddeeeeffff00001111-png',
  'logo anahtarı kaydedildi');

select * from finish();
rollback;
