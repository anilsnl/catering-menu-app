-- #7 çalışan girişi, oturum ve seçim RPC'leri. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak)
-- ---------------------------------------------------------------------------
-- Seçim yalnızca bu haftanın günlerine (#21); kapanış gün sonuna alınır ki test saatten bağımsız olsun.
create temp table k as
select
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date as mon,
  (now() at time zone 'Europe/Istanbul')::date as today,
  (now() at time zone 'Europe/Istanbul')::date - 1 as yesterday,
  (now() at time zone 'Europe/Istanbul')::date + 7 as next_week,
  (select id from public.categories where key = 'main') as c_main,
  (select id from public.categories where key = 'soup') as c_soup;
grant select on k to public;

-- Anonim RPC çağrılarının sonuçları
create temp table r (name text primary key, v jsonb);
grant all on r to public;

update public.tenant_settings set login_max_attempts = 5, login_lock_minutes = 15 where id;
-- Dün geçmiş gün (#100): kurulum bakım atlatmasıyla yazılır
set local app.bypass_past_day = 'on';
insert into public.service_days (day, is_open) values
  ((select today from k), true), ((select yesterday from k), true), ((select next_week from k), true)
  on conflict (day) do update set is_open = true;
reset app.bypass_past_day;

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.package_rules (package_id, category_id, option_count, pick_count) values
  ('00000000-0000-0000-0000-00000000a001', (select c_main from k), 2, 1),
  ('00000000-0000-0000-0000-00000000a001', (select c_soup from k), 1, 1);
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select c_main from k), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000000d002', (select c_main from k), '{"tr":"Karnıyarık"}'),
  ('00000000-0000-0000-0000-00000000d003', (select c_soup from k), '{"tr":"Mercimek"}');
-- Kurulum: yayındaki menüye kalem eklenir. #14'ün kapanış kilidi test saatine göre bugünü
-- kilitleyebileceği için kurulumda atlanır (yalnızca postgres; kilidin kendisini weekly_menu.test.sql sınar).
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (id, package_id, week_start, status, published_at) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', (select mon from k), 'published', now());
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b1', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b1', (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-0000000000b1', (select today from k), (select c_soup from k), '00000000-0000-0000-0000-00000000d003');
set local app.bypass_menu_lock = 'off';

insert into public.firms (id, name, slug, package_id, quota, qr_token, is_active, cutoff_time) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, 'qr-aksoy', true, '23:59:59'),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, 'qr-deniz', false, null);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Şahin', '0873', true),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Demir', '1111', false),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f002', 'Zeynep', 'Ak', '2222', true);

-- ---------------------------------------------------------------------------
-- anon: giriş
-- ---------------------------------------------------------------------------
set local role anon;
set local request.headers = '{"cf-connecting-ip":"203.0.113.7"}';

insert into r values
  ('wrong_qr', public.employee_login('test-aksoy', 'eski-qr', 'Şahin', '0873')),
  ('ok', public.employee_login('test-aksoy', 'qr-aksoy', '  sahin ', '0873')),
  ('remember', public.employee_login('test-aksoy', 'qr-aksoy', 'ŞAHİN', '0873', true)),
  ('inactive_emp', public.employee_login('test-aksoy', 'qr-aksoy', 'Demir', '1111')),
  ('inactive_firm', public.employee_login('test-deniz', 'qr-deniz', 'Ak', '2222'));

select is((select v from r where name = 'wrong_qr'), '{"ok":false,"error":"invalid_credentials"}'::jsonb, 'eski QR token ile giriş yapılamaz');
select is((select v ->> 'ok' from r where name = 'ok'), 'true', 'doğru bilgilerle giriş (Türkçe karakter, büyük/küçük harf, boşluk toleransı)');
select ok((select v ->> 'token' from r where name = 'ok') ~ '^[0-9a-f]{64}$', 'token 32 bayt rastgele, hex');
select is((select v #>> '{employee,first_name}' from r where name = 'ok'), 'Mehmet', 'yanıtta çalışan bilgisi');
select ok(
  (select (v ->> 'expires_at')::timestamptz between now() + interval '13 hours 59 minutes' and now() + interval '14 hours 1 minute' from r where name = 'ok'),
  'oturum 14 saat');
select ok(
  (select (v ->> 'expires_at')::timestamptz between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour' from r where name = 'remember'),
  '"bu cihazda hatırla" 30 gün');
select is((select v from r where name = 'inactive_emp'), '{"ok":false,"error":"invalid_credentials"}'::jsonb, 'pasif çalışan giriş yapamaz');
select is((select v from r where name = 'inactive_firm'), '{"ok":false,"error":"invalid_credentials"}'::jsonb, 'pasif firma giriş yapamaz');
select throws_ok('select * from app.employee_sessions', '42501', null, 'anon oturum tablosunu okuyamaz');
select throws_ok('select * from public.login_attempts', '42501', null, 'anon giriş denemelerini okuyamaz');

-- ---------------------------------------------------------------------------
-- anon: hafta ve seçim
-- ---------------------------------------------------------------------------
insert into r values
  ('week', public.employee_week((select v ->> 'token' from r where name = 'ok'), (select today from k))),
  ('week_bad', public.employee_week(repeat('0', 64), (select mon from k))),
  ('sel1', public.employee_select((select v ->> 'token' from r where name = 'ok'), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'));
insert into r values
  ('sel2', public.employee_select((select v ->> 'token' from r where name = 'ok'), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000000d002'));
insert into r values
  ('sel_wrong_cat', public.employee_select((select v ->> 'token' from r where name = 'ok'), (select today from k), (select c_main from k), '00000000-0000-0000-0000-00000000d003')),
  ('sel_past', public.employee_select((select v ->> 'token' from r where name = 'ok'), (select yesterday from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001')),
  ('sel_next_week', public.employee_select((select v ->> 'token' from r where name = 'ok'), (select next_week from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001'));

select is(
  (select jsonb_array_length(v -> 'days') || ':' || (v ->> 'week_start') from r where name = 'week'),
  '7:' || (select mon from k),
  'hafta pazartesiye yuvarlanır, 7 gün döner');
select is(
  (select jsonb_array_length(d -> 'items') from r, jsonb_array_elements(v -> 'days') d where name = 'week' and d ->> 'day' = (select today::text from k)),
  3,
  'yayınlanmış menü kalemleri görünür');
select is((select v from r where name = 'week_bad'), '{"ok":false,"error":"session_invalid"}'::jsonb, 'geçersiz token menü göremez');
select is((select v from r where name = 'sel2'), '{"ok":true}'::jsonb, 'seçim değiştirilir');
select is((select v from r where name = 'sel_wrong_cat'), '{"ok":false,"error":"not_on_menu"}'::jsonb, 'kategoriye uymayan yemek seçilemez');
select is((select v from r where name = 'sel_past'), '{"ok":false,"error":"cutoff_passed"}'::jsonb, 'kapanış saatinden sonra seçim yapılamaz');
select is((select v from r where name = 'sel_next_week'), '{"ok":false,"error":"not_open_yet"}'::jsonb, 'sonraki haftanın günü seçilemez (önizleme)');

reset role;
select results_eq(
  $$select dish_id from public.selections where employee_id = '00000000-0000-0000-0000-00000000e001'$$,
  $$values ('00000000-0000-0000-0000-00000000d002'::uuid)$$,
  'seçim tek satır, son seçilen yemek');
select ok(
  not exists (select 1 from app.employee_sessions s, r where r.name = 'ok' and s.token_hash = convert_to(r.v ->> 'token', 'UTF8'))
  and exists (select 1 from app.employee_sessions s, r where r.name = 'ok' and s.token_hash = sha256(convert_to(r.v ->> 'token', 'UTF8'))),
  'token düz değil, sha256 özeti saklanır');
select ok(
  not exists (select 1 from public.login_attempts where ip_hash = '203.0.113.7' or ip_hash !~ '^[0-9a-f]{64}$'),
  'giriş denemelerinde IP tuzlu özet olarak saklanır');

-- ---------------------------------------------------------------------------
-- Deneme sınırı
-- ---------------------------------------------------------------------------
set local role anon;
-- 5 hatalı deneme (doğru soyad, yanlış 4 hane), sonra doğru bilgilerle 6. deneme
insert into r select 'fail' || g, public.employee_login('test-aksoy', 'qr-aksoy', 'Şahin', '9999') from generate_series(1, 5) g;
insert into r values ('locked', public.employee_login('test-aksoy', 'qr-aksoy', 'Şahin', '0873'));
select ok(
  (select v ->> 'error' = 'locked' and (v ->> 'retry_after')::int between 1 and 900 from r where name = 'locked'),
  '6. denemede kilit ve kalan süre (doğru bilgiyle bile)');

reset role;
update public.login_attempts set created_at = created_at - interval '16 minutes' where firm_id = '00000000-0000-0000-0000-00000000f001';
set local role anon;
insert into r values ('after_lock', public.employee_login('test-aksoy', 'qr-aksoy', 'Şahin', '0873'));
select is((select v ->> 'ok' from r where name = 'after_lock'), 'true', 'kilit süresi dolunca giriş yapılır');

-- Aynı IP'den farklı soyadlarla tarama: 20 hatadan sonra IP kilitlenir
insert into r select 'scan' || g, public.employee_login('test-aksoy', 'qr-aksoy', 'Soyad' || g, '0000') from generate_series(1, 20) g;
insert into r values ('ip_locked', public.employee_login('test-aksoy', 'qr-aksoy', 'Baska', '0000'));
select is((select v ->> 'error' from r where name = 'ip_locked'), 'locked', 'IP başına tarama sınırı');

-- ---------------------------------------------------------------------------
-- Oturumun bitmesi
-- ---------------------------------------------------------------------------
insert into r values ('logout', public.employee_logout((select v ->> 'token' from r where name = 'remember')));
insert into r values ('after_logout', public.employee_week((select v ->> 'token' from r where name = 'remember'), (select mon from k)));
select is((select v ->> 'error' from r where name = 'after_logout'), 'session_invalid', 'çıkıştan sonra token geçersiz');

insert into r values ('desel_ok', public.employee_select((select v ->> 'token' from r where name = 'after_lock'), (select today from k), (select c_main from k), null));
select is((select v from r where name = 'desel_ok'), '{"ok":true}'::jsonb, 'seçim kaldırılabilir (yemek null)');

reset role;
select is((select count(*)::int from public.selections where employee_id = '00000000-0000-0000-0000-00000000e001'), 0, 'kaldırılan seçim silinir');
update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e001';
set local role anon;
insert into r values ('after_deactivate', public.employee_week((select v ->> 'token' from r where name = 'after_lock'), (select mon from k)));
select is((select v ->> 'error' from r where name = 'after_deactivate'), 'session_invalid', 'pasife alınan çalışanın oturumu düşer');
insert into r values ('deselect', public.employee_select((select v ->> 'token' from r where name = 'after_lock'), (select today from k), (select c_main from k), null));
select is((select v ->> 'error' from r where name = 'deselect'), 'session_invalid', 'pasif çalışan seçim yapamaz');

reset role;
select * from finish();
rollback;
