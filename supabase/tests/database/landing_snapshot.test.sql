-- #29 Landing build'i yalnızca yayınlanmış içeriği görür (taslak build'e girmez).
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'catering_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, logo_path) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001',
   '00000000-0000-0000-0000-00000000f001/11112222333344445555666677778888');
insert into public.dishes (id, category_id, name_i18n, image_path) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'),
   '{"tr":"Hünkâr beğendi"}', 'dddddddddddddddddddddddddddddddd');

-- Taslak: admin içerik girer (henüz yayın yok)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.landing_settings set slogan_i18n = '{"tr":"Her gün taze"}', show_client_logos = true where id;
insert into public.landing_slides (id, image_path, title_i18n) values
  ('00000000-0000-0000-0000-0000000005a1', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"tr":"İlk slayt"}');
insert into public.landing_featured (dish_id, sort) values ('00000000-0000-0000-0000-00000000d001', 0);
insert into public.landing_featured (image_path, title_i18n, sort) values
  ('ffffffffffffffffffffffffffffffff-jpg', '{"tr":"Şef tabağı"}', 1);
insert into public.landing_contacts (full_name, phone) values ('Ayşe Yılmaz', '+905321234567');

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.landing_content() -> 'slides', '[]'::jsonb, 'hiç yayın yokken taslak slayt build''e girmez');
select is(public.landing_content() -> 'settings' -> 'slogan_i18n', '{}'::jsonb, 'yayın yokken ayarlar boş');
select is(public.landing_content() -> 'clients', '[]'::jsonb, 'logolar için izin henüz yayınlanmadı');
select is(public.landing_content() ->> 'published_at', null, 'yayın zamanı yok');
select throws_ok($$select app.landing_draft_content()$$, '42501', null, 'anonim taslağı okuyamaz');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select app.landing_draft_content()$$, '42501', null, 'oturum açmış kullanıcı da taslağı RPC ile okuyamaz');

-- Yayınla (Edge Function, service role)
reset role;
set local role service_role;
select ok(public.mark_landing_published() is not null, 'yayın kopyayı yazar ve zamanı döner');
reset role;

set local role anon;
select is(
  public.landing_content() -> 'slides',
  '[{"image_path":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","title_i18n":{"tr":"İlk slayt"},"subtitle_i18n":{}}]'::jsonb,
  'yayından sonra slayt görünür');
select results_eq(
  $$select f ->> 'image_bucket', f ->> 'image_path', f -> 'title_i18n' ->> 'tr'
      from jsonb_array_elements(public.landing_content() -> 'featured') f$$,
  $$values ('dishes'::text, 'dddddddddddddddddddddddddddddddd'::text, 'Hünkâr beğendi'::text),
           ('landing', 'ffffffffffffffffffffffffffffffff-jpg', 'Şef tabağı')$$,
  'öne çıkan: kütüphane yemeği dishes, özel görsel landing bucket''ında; ad yemekten');
select is(
  public.landing_content() -> 'clients',
  '[{"name":"Aksoy Lojistik","logo_path":"00000000-0000-0000-0000-00000000f001/11112222333344445555666677778888"}]'::jsonb,
  'yayınlanmış izinle aktif ve logolu firmalar');

-- Yayından sonraki taslak değişiklikler bir sonraki yayına kadar görünmez
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.landing_slides set title_i18n = '{"tr":"Taslak başlık"}' where id = '00000000-0000-0000-0000-0000000005a1';
update public.landing_settings set show_client_logos = false where id;
delete from public.landing_contacts;
reset role;
set local role anon;
select is(public.landing_content() -> 'slides' -> 0 -> 'title_i18n' ->> 'tr', 'İlk slayt', 'taslak başlık build''e girmez');
select is(jsonb_array_length(public.landing_content() -> 'contacts'), 1, 'silinen kartvizit yayından ancak yeni yayınla düşer');

-- Yayındaki slaydın görseli satırı silinse de kullanılmayan sayılmaz
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into storage.objects (bucket_id, name) values
  ('landing', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/400.webp'),
  ('landing', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/400.webp');
delete from public.landing_slides;
select results_eq(
  $$select bucket_id, image_key from public.unused_images() where bucket_id = 'landing'$$,
  $$values ('landing'::text, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'::text)$$,
  'yayındaki kopyanın görseli silinmeye aday değil');

-- Yeniden yayınla: taslak artık yayında
reset role;
set local role service_role;
select public.mark_landing_published();
reset role;
set local role anon;
select is(
  (public.landing_content() -> 'slides', public.landing_content() -> 'clients')::text,
  ('[]'::jsonb, '[]'::jsonb)::text,
  'yeni yayında silinen slayt ve kapatılan logo izni düşer');

reset role;
select * from finish();
rollback;
