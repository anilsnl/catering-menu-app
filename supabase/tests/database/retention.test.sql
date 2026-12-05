-- #10 KVKK: saklama süreleri, çalışan anonimleştirme, aydınlatma metni bağlantısı.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '0873'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Demir', '1204');
update public.tenant_settings set selection_retention_months = 24, kvkk_url = 'https://aromayemek.com/kvkk' where id;

set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000000e001', current_date - interval '25 months', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-00000000e001', current_date - interval '1 month', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001');
reset app.bypass_selection_rules;
-- Raw login attempts are kept two days, then counted per day and deleted (#143; login_throttling.test.sql).
insert into public.login_attempts (firm_id, last_name_key, success, created_at) values
  ('00000000-0000-0000-0000-00000000f001', 'KAYA', false, now() - interval '3 days'),
  ('00000000-0000-0000-0000-00000000f001', 'DEMIR', false, now() - interval '1 day');
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at) values
  ('\x01', '00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', now() - interval '3 days'),
  ('\x02', '00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', now() + interval '1 day');

-- Günlük temizlik
create temp table r as select app.purge_old_data() as v;
select ok((select (v ->> 'login_attempts')::int >= 1 and (v ->> 'employee_sessions')::int >= 1
                  and (v ->> 'selections')::int >= 1 from r),
  'temizlik silinen satır sayılarını döner');
select is((select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000000e001'), 1,
  'saklama süresi içindeki seçim kalır');
select results_eq($$select last_name_key from public.login_attempts where firm_id = '00000000-0000-0000-0000-00000000f001'$$,
  $$values ('DEMIR'::text)$$, 'login attempts older than two days are deleted, newer ones are kept');
select results_eq($$select token_hash from app.employee_sessions where employee_id = '00000000-0000-0000-0000-00000000e001'$$,
  $$values ('\x02'::bytea)$$, 'süresi 1 günden fazla geçmiş oturum silinir, geçerli oturum kalır');
select is((select count(*)::int from cron.job where jobname = 'cma-purge-old-data'), 1, 'temizlik her gün zamanlanmış');

-- Anonimleştirme
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$select public.anonymize_employee('00000000-0000-0000-0000-00000000e001')$$,
  '42501', null, 'firma yetkilisi anonimleştiremez (yalnızca pasife alır)');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.anonymize_employee('00000000-0000-0000-0000-00000000e001')$$, 'admin anonimleştirir');
reset role;
select results_eq(
  $$select first_name, last_name, phone_last4, is_active, anonymized_at is not null from public.employees where id = '00000000-0000-0000-0000-00000000e001'$$,
  $$values ('—'::text, '—'::text, '0000'::bpchar, false, true)$$,
  'ad, soyad ve son 4 hane silinir, çalışan pasif');
select is((select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000000e001'), 1,
  'seçim geçmişi korunur (raporlardaki sayılar değişmez)');
select is((select count(*)::int from app.employee_sessions where employee_id = '00000000-0000-0000-0000-00000000e001'), 0,
  'oturumlar silinir');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$update public.employees set first_name = 'Mehmet', is_active = true where id = '00000000-0000-0000-0000-00000000e001'$$,
  '42501', null, 'anonim çalışan geri getirilemez');
select throws_ok(
  $$update public.employees set anonymized_at = now() where id = '00000000-0000-0000-0000-00000000e002'$$,
  '42501', null, 'anonimleştirme doğrudan UPDATE ile yapılamaz');
reset role;

-- Aydınlatma metni bağlantısı (giriş ekranında, oturum yokken)
set local role anon;
select is(public.public_settings() ->> 'kvkk_url', 'https://aromayemek.com/kvkk', 'anonim kullanıcı aydınlatma metni bağlantısını alır');
select throws_ok($$select app.purge_old_data()$$, '42501', null, 'anonim temizlik çalıştıramaz');

reset role;
select * from finish();
rollback;
