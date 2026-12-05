-- #29 The landing build sees only published content (drafts never reach the build).
-- Run: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

-- Start from a known landing state whatever the seed contains (everything is rolled back at the end).
delete from public.landing_slides;
delete from public.landing_featured;
delete from public.landing_contacts;
update public.landing_settings
   set slogan_i18n = '{}', show_client_logos = false, published_content = null, last_published_at = null
 where id;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'catering_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, logo_path, is_active) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001',
   '00000000-0000-0000-0000-00000000f001/11112222333344445555666677778888', true),
  ('00000000-0000-0000-0000-00000000f002', 'Pasif Firma', 'test-pasif', '00000000-0000-0000-0000-00000000a001',
   '00000000-0000-0000-0000-00000000f002/99998888777766665555444433332222', false);
insert into public.dishes (id, category_id, name_i18n, image_path) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'),
   '{"tr":"Hünkâr beğendi"}', 'dddddddddddddddddddddddddddddddd');

-- Draft: the admin enters content (nothing published yet)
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
select is(public.landing_content() -> 'slides', '[]'::jsonb, 'draft slides do not reach the build before any publish');
select is(public.landing_content() -> 'settings' -> 'slogan_i18n', '{}'::jsonb, 'settings are empty before any publish');
select is(public.landing_content() -> 'clients', '[]'::jsonb, 'the client logos consent is not published yet');
select is(public.landing_content() ->> 'published_at', null, 'there is no publish time');
select throws_ok($$select app.landing_draft_content()$$, '42501', null, 'anon cannot read the draft');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$select app.landing_draft_content()$$, '42501', null, 'a signed-in user cannot read the draft through RPC either');

-- Publish (Edge Function, service role)
reset role;
set local role service_role;
select ok(public.mark_landing_published() is not null, 'publishing writes the snapshot and returns the time');
reset role;

set local role anon;
select is(
  public.landing_content() -> 'slides',
  '[{"image_path":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","title_i18n":{"tr":"İlk slayt"},"subtitle_i18n":{}}]'::jsonb,
  'the slide is visible after publishing');
select results_eq(
  $$select f ->> 'image_bucket', f ->> 'image_path', f -> 'title_i18n' ->> 'tr'
      from jsonb_array_elements(public.landing_content() -> 'featured') f$$,
  $$values ('dishes'::text, 'dddddddddddddddddddddddddddddddd'::text, 'Hünkâr beğendi'::text),
           ('landing', 'ffffffffffffffffffffffffffffffff-jpg', 'Şef tabağı')$$,
  'featured: a library dish uses the dishes bucket, a custom image the landing bucket; the name comes from the dish');
select ok(
  public.landing_content() -> 'clients'
    @> '[{"name":"Aksoy Lojistik","logo_path":"00000000-0000-0000-0000-00000000f001/11112222333344445555666677778888"}]'::jsonb,
  'with the published consent, active firms with a logo are listed');
select ok(
  not exists (
    select 1 from jsonb_array_elements(public.landing_content() -> 'clients') c where c ->> 'name' = 'Pasif Firma'
  ),
  'an inactive firm is not listed');

-- Draft changes after publishing stay invisible until the next publish
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.landing_slides set title_i18n = '{"tr":"Taslak başlık"}' where id = '00000000-0000-0000-0000-0000000005a1';
update public.landing_settings set show_client_logos = false where id;
delete from public.landing_contacts;
reset role;
set local role anon;
select is(public.landing_content() -> 'slides' -> 0 -> 'title_i18n' ->> 'tr', 'İlk slayt', 'a draft title does not reach the build');
select is(jsonb_array_length(public.landing_content() -> 'contacts'), 1, 'a deleted business card stays live until the next publish');

-- The image of a published slide is not a cleanup candidate even after its row is deleted
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into storage.objects (bucket_id, name) values
  ('landing', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/400.webp'),
  ('landing', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/400.webp');
delete from public.landing_slides;
select results_eq(
  $$select bucket_id, image_key from public.unused_images()
     where bucket_id = 'landing'
       and image_key in ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')$$,
  $$values ('landing'::text, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'::text)$$,
  'an image of the published snapshot is not a cleanup candidate');

-- Publish again: the draft is now live
reset role;
set local role service_role;
select public.mark_landing_published();
reset role;
set local role anon;
select is(public.landing_content() -> 'slides', '[]'::jsonb, 'the next publish drops the deleted slide');
select is(public.landing_content() -> 'clients', '[]'::jsonb, 'the next publish drops the withdrawn logos consent');

reset role;
select * from finish();
rollback;
