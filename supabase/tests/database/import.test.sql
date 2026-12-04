-- #17 çalışan içe aktarma (veri tarafı). Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 5),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 5);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f002');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873', true),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Demir', '1111', false);

create temp table r (name text primary key, v jsonb);
grant all on r to public;

-- Dosya: 7 satır
create temp table f as select $j$[
  {"first_name": "Ayşe", "last_name": "Yılmaz", "last4": "4521"},
  {"first_name": "MEHMET", "last_name": " kaya ", "last4": "0873"},
  {"first_name": "Elif", "last_name": "Demir", "last4": "1111"},
  {"first_name": "Selin", "last_name": "Kaya", "last4": "0873"},
  {"first_name": "Can", "last_name": "Öz", "last4": "12a4"},
  {"first_name": "Deniz", "last_name": "Ak", "phone": "0532 111 22 33"},
  {"first_name": "Ayşe", "last_name": "YILMAZ", "last4": "4521"}
]$j$::jsonb as rows;
grant select on f to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into r values ('dry', public.import_employees('00000000-0000-0000-0000-00000000f001', (select rows from f)));

select results_eq(
  $$select (x ->> 'row')::int, x ->> 'status', coalesce(x ->> 'reason', '') from r, jsonb_array_elements(v -> 'rows') x where name = 'dry' order by 1$$,
  $$values (1, 'insert', ''), (2, 'exists', ''), (3, 'reactivate', ''), (4, 'insert', 'login_conflict'),
           (5, 'invalid', 'last4'), (6, 'invalid', 'full_phone_not_allowed'), (7, 'duplicate', '')$$,
  'deneme: satır satır durum ve neden');
select is((select v -> 'summary' from r where name = 'dry'),
  '{"insert": 2, "reactivate": 1, "exists": 1, "invalid": 2, "duplicate": 1, "quota_exceeded": 0}'::jsonb,
  'deneme: özet');
select is((select count(*)::int from public.employees where firm_id = '00000000-0000-0000-0000-00000000f001'), 2,
  'deneme hiçbir şey yazmaz');

insert into r values ('real', public.import_employees('00000000-0000-0000-0000-00000000f001', (select rows from f), false));
select is((select v -> 'summary' from r where name = 'real'), (select v -> 'summary' from r where name = 'dry'),
  'gerçek yazma denemeyle aynı sonucu verir');
select is((select count(*)::int from public.employees where firm_id = '00000000-0000-0000-0000-00000000f001' and is_active), 4,
  '2 yeni + 1 yeniden aktif + 1 mevcut = 4 aktif');
select ok((select x ? 'employee_id' from r, jsonb_array_elements(v -> 'rows') x where name = 'real' and (x ->> 'row')::int = 1),
  'eklenen satır çalışan kimliğini döner');
select is((select count(*)::int from public.employees where last_name = 'Ak'), 0,
  'tam telefonlu satır yazılmaz');

-- Kontenjan: 5 kontenjan, 4 aktif → 3 yeni satırdan 1'i girer
insert into r values ('quota', public.import_employees('00000000-0000-0000-0000-00000000f001', $j$[
  {"first_name": "A", "last_name": "Bir", "last4": "0001"},
  {"first_name": "B", "last_name": "İki", "last4": "0002"},
  {"first_name": "C", "last_name": "Üç", "last4": "0003"}
]$j$::jsonb, false));
select results_eq(
  $$select x ->> 'status' from r, jsonb_array_elements(v -> 'rows') x where name = 'quota' order by (x ->> 'row')::int$$,
  $$values ('insert'), ('quota_exceeded'), ('quota_exceeded')$$,
  'kontenjanı aşan satırlar ayrı listelenir, yazılmaz');

select throws_ok(
  $$select public.import_employees('00000000-0000-0000-0000-00000000f001', '{"a": 1}'::jsonb)$$,
  '22023', null, 'satır listesi dizi olmalı');

-- Firma yetkilisi
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$select public.import_employees('00000000-0000-0000-0000-00000000f001', '[]'::jsonb)$$,
  '42501', null, 'yetkili başka firmaya içe aktaramaz');
select is(
  (public.import_employees('00000000-0000-0000-0000-00000000f002',
     '[{"first_name": "Zeynep", "last_name": "Ak", "last4": "2222"}]'::jsonb, false) -> 'summary' ->> 'insert')::int,
  1, 'yetkili kendi firmasına içe aktarır');

reset role;
set local role anon;
select throws_ok($$select public.import_employees('00000000-0000-0000-0000-00000000f002', '[]'::jsonb)$$, '42501', null, 'anonim çağıramaz');

reset role;
select * from finish();
rollback;
