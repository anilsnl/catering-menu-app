-- #28 landing yayın durumu. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');

-- Başlangıç: yayınlanmış say
do $$ begin perform public.mark_landing_published(); end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is((public.landing_status() ->> 'has_unpublished_changes')::boolean, false, 'yayından sonra değişiklik yok');

insert into public.landing_slides (id, image_path) values ('00000000-0000-0000-0000-0000000005a1', 'abc');
select is((public.landing_status() ->> 'has_unpublished_changes')::boolean, true, 'slayt eklemek değişiklik sayılır');

reset role;
do $$ begin perform public.mark_landing_published(); end $$;
set local role authenticated;
select is((public.landing_status() ->> 'has_unpublished_changes')::boolean, false, 'yayınlayınca uyarı kalkar');
select ok((public.landing_status() ->> 'last_published_at') is not null, 'son yayın zamanı döner');

delete from public.landing_slides where id = '00000000-0000-0000-0000-0000000005a1';
select is((public.landing_status() ->> 'has_unpublished_changes')::boolean, true, 'silmek de değişiklik sayılır');

reset role;
do $$ begin perform public.mark_landing_published(); end $$;
set local role authenticated;
update public.landing_settings set slogan_i18n = '{"tr":"Her gün taze"}' where id;
select is((public.landing_status() ->> 'has_unpublished_changes')::boolean, true, 'genel ayar değişikliği sayılır');

-- Yetkiler
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.landing_status()$$, '42501', null, 'firma yetkilisi yayın durumunu göremez');
select throws_ok($$select public.mark_landing_published()$$, '42501', null, 'oturum açmış kullanıcı yayın zamanını yazamaz (yalnızca Edge Function)');
reset role;
set local role anon;
select throws_ok($$select public.landing_status()$$, '42501', null, 'anonim göremez');

reset role;
select * from finish();
rollback;
