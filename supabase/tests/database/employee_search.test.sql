-- #101 "Tüm firmalar" çalışan araması: firmalar arası ad/soyad araması, firma adıyla, sınırlı ve sayfalı.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'rolsuz@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 50),
  ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', 50);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Şahin', '1001', true),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f002', 'Ayşe', 'Şahinler', '1002', true),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f002', 'Şahin', 'Ak Yıldız', '1003', false),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Çelik', '1004', true),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-00000000f002', 'Can', 'Sa%hin', '1005', true),
  ('00000000-0000-0000-0000-00000000e006', '00000000-0000-0000-0000-00000000f001', 'Kerem', 'Şahin', '1006', true);
-- Sınır denemesi için 120 pasif çalışan (kontenjana sayılmaz)
insert into public.employees (firm_id, first_name, last_name, phone_last4, is_active)
select '00000000-0000-0000-0000-00000000f002', 'Kişi ' || g, 'Toplu', lpad(g::text, 4, '0'), false
from generate_series(1, 120) g;
-- Anonimleştirilmiş çalışan aramada görünmez
update public.employees set first_name = '—', last_name = '—', is_active = false, anonymized_at = now()
where id = '00000000-0000-0000-0000-00000000e006';

set local role anon;
select throws_ok($$select * from public.search_employees('sahin')$$, '42501', null, 'anonim arama yapamaz');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select results_eq(
  $$select last_name, firm_name, is_active from public.search_employees('sahin')$$,
  $$values ('Şahin'::text, 'Aksoy Lojistik'::text, true),
           ('Şahinler', 'Bereket Tekstil', true),
           ('Ak Yıldız', 'Bereket Tekstil', false)$$,
  'soyad ve ad başından, Türkçe harf duyarsız, bütün firmalarda; firma adıyla; aktifler önce');
select results_eq(
  $$select first_name from public.search_employees('  ÇELİK ')$$,
  $$values ('Elif'::text)$$, 'büyük harf ve boşluk fark etmez');
select results_eq(
  $$select last_name from public.search_employees('ayse sah')$$,
  $$values ('Şahinler'::text)$$, '"ad soyad" ile aranır');
select results_eq(
  $$select first_name from public.search_employees('ak yil')$$,
  $$values ('Şahin'::text)$$, 'iki kelimelik soyadla aranır');
select results_eq(
  $$select first_name from public.search_employees('celik elif')$$,
  $$values ('Elif'::text)$$, '"soyad ad" ile aranır');
select is((select count(*)::int from public.search_employees('S')), 0, 'tek harfle arama sonuç döndürmez');
select is((select count(*)::int from public.search_employees('%%')), 0, 'joker karakter her şeyi döndürmez');
select results_eq(
  $$select last_name from public.search_employees('sa%h')$$,
  $$values ('Sa%hin'::text)$$, 'yüzde işareti metin olarak aranır');
select is((select count(*)::int from public.search_employees('— —')), 0, 'anonimleştirilmiş çalışan aranamaz');

select results_eq(
  $$select last_name from public.search_employees('sahin', 2)$$,
  $$values ('Şahin'::text), ('Şahinler')$$, 'sınır');
select results_eq(
  $$select last_name from public.search_employees('sahin', 2, 2)$$,
  $$values ('Ak Yıldız'::text)$$, 'sayfa');
select is((select count(*)::int from public.search_employees('toplu', 1000)), 100,
  'sınır sunucuda en çok 100');

-- Firma yetkilisi yalnızca kendi firmasını görür (RLS)
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select results_eq(
  $$select last_name, firm_name from public.search_employees('sahin')$$,
  $$values ('Şahin'::text, 'Aksoy Lojistik'::text)$$,
  'firma yetkilisi yalnızca kendi firmasının çalışanını bulur');

-- Rolü olmayan hesap hiçbir şey bulamaz
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
select is((select count(*)::int from public.search_employees('sahin')), 0, 'rolü olmayan hesap sonuç alamaz');

select * from finish();
rollback;
