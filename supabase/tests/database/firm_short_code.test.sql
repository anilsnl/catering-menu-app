-- #77 Firma kodu (QR okutamayan cihazlar), QR yenileme ve koddan giriş adresi. Çalıştırma: `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

-- ---------------------------------------------------------------------------
-- Test verisi (postgres olarak)
-- ---------------------------------------------------------------------------
-- ...a1 catering admin, ...b1 yalnızca Aksoy yetkilisi
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, qr_token, short_code, is_active) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, 'qr-aksoy-0123456789', '7Q4X9M', true),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, 'qr-deniz-0123456789', 'D3N1Z0', false);
-- Kod verilmeden eklenen firma: sunucu üretir
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f003', 'Nova Yazılım', 'test-nova', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.profiles (user_id, role, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin', 'Admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin', 'Yetkili');
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');

-- ---------------------------------------------------------------------------
-- Şema ve kod üretimi
-- ---------------------------------------------------------------------------
select col_not_null('public', 'firms', 'short_code', 'short_code zorunlu');
select col_is_unique('public', 'firms', 'short_code', 'short_code benzersiz');
select matches(
  (select short_code from public.firms where slug = 'test-nova'),
  '^[0-9A-HJKMNP-TV-Z]{6}$',
  'kod verilmezse 6 haneli Crockford kodu üretilir');
select ok(
  (select bool_and(c ~ '^[0-9A-HJKMNP-TV-Z]{6}$') from (select app.random_firm_code() as c from generate_series(1, 500)) g),
  'üretilen kodlar hep alfabede: I, L, O, U yok');
select cmp_ok(
  (select count(distinct app.random_firm_code()) from generate_series(1, 500)), '>', 495::bigint,
  'üretilen kodlar rastgele (500 denemede tekrar yok denecek kadar az)');
select throws_ok(
  $$insert into public.firms (name, slug, package_id, short_code) values ('Kötü Kod', 'test-kotu', '00000000-0000-0000-0000-00000000a001', 'abc-12')$$,
  '23514', null, 'alfabe dışı ya da biçimsiz kod saklanamaz');
select throws_ok(
  $$insert into public.firms (name, slug, package_id, short_code) values ('Aynı Kod', 'test-ayni', '00000000-0000-0000-0000-00000000a001', '7Q4X9M')$$,
  '23505', null, 'aynı kod iki firmada olamaz');

-- ---------------------------------------------------------------------------
-- Normalize: tire, boşluk, küçük harf, karışan harfler
-- ---------------------------------------------------------------------------
select is(app.normalize_firm_code('7Q4-X9M'), '7Q4X9M', 'tireli');
select is(app.normalize_firm_code('7q4x9m'), '7Q4X9M', 'küçük harf');
select is(app.normalize_firm_code(' 7q4 x9m '), '7Q4X9M', 'boşluklu');
select is(app.normalize_firm_code('7Q4–X9M'), '7Q4X9M', 'otomatik düzeltmenin uzun tiresi');
select is(app.normalize_firm_code('dOiLlı'), 'D01111', 'O → 0; I, L, ı → 1');
select is(app.normalize_firm_code('D3NİZO'), 'D3N1Z0', 'Türkçe klavyenin İ harfi → 1');
select is(app.normalize_firm_code('7Q4X9'), null, 'eksik hane: geçersiz');
select is(app.normalize_firm_code('7Q4X9MM'), null, 'fazla hane: geçersiz');
select is(app.normalize_firm_code('7Q4X9U'), null, 'U alfabede yok: geçersiz');
select is(app.normalize_firm_code(null), null, 'boş: geçersiz');

-- ---------------------------------------------------------------------------
-- Koddan giriş adresi (anon)
-- ---------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is(
  public.firm_code_login('7q4-x9m'),
  '{"ok": true, "slug": "test-aksoy", "qr_token": "qr-aksoy-0123456789"}'::jsonb,
  'doğru kod (küçük harf, tireli): firmanın slug''ı ve QR token''ı');
select is(public.firm_code_login('7Q4X9M') ->> 'slug', 'test-aksoy', 'tiresiz büyük harf');
select is(public.firm_code_login('7Q4 X9M') ->> 'slug', 'test-aksoy', 'boşluklu');
select is(
  public.firm_code_login('D3N-1Z0'),
  '{"ok": false, "error": "inactive", "firm": {"name": "Deniz Tekstil"}}'::jsonb,
  'pasif firma: firm_login_info ile aynı biçim');
select is(public.firm_code_login('ZZZ-ZZZ'), '{"ok": false, "error": "invalid"}'::jsonb, 'olmayan kod: geçersiz');
select is(public.firm_code_login('12'), '{"ok": false, "error": "invalid"}'::jsonb, 'biçimsiz kod: geçersiz');
select is(public.firm_code_login(null), '{"ok": false, "error": "invalid"}'::jsonb, 'kod yok: geçersiz');
select is_empty('select 1 from public.firms', 'anon firmaları (ve kodları) tablodan okuyamaz');
select throws_ok($$select public.rotate_firm_qr('00000000-0000-0000-0000-00000000f001')$$, '42501', null,
  'anon QR yenileyemez');

-- IP başına hatalı deneme sınırı (varsayılan 5 × 4 = 20); doğru kod sayılmaz
set local request.headers = '{"cf-connecting-ip":"203.0.113.9"}';
select is(
  (select count(*) from generate_series(1, 20) g where public.firm_code_login('ZZZZZ' || g % 10) ->> 'error' = 'invalid'),
  20::bigint, 'ilk 20 hatalı deneme: geçersiz');
select is(public.firm_code_login('7Q4X9M') ->> 'error', 'locked', 'sınır aşılınca doğru kod da kilitli');
select cmp_ok((public.firm_code_login('7Q4X9M') ->> 'retry_after')::integer, '>', 0, 'kilitte retry_after saniye');
set local request.headers = '{"cf-connecting-ip":"198.51.100.4"}';
select is(public.firm_code_login('7Q4X9M') ->> 'slug', 'test-aksoy', 'başka IP etkilenmez');
reset request.headers;

-- ---------------------------------------------------------------------------
-- Firma yetkilisi: yalnızca kendi firmasının QR'ı ve kodu
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

select results_eq(
  'select slug, qr_token, short_code from public.firms order by slug',
  $$values ('test-aksoy'::text, 'qr-aksoy-0123456789'::text, '7Q4X9M'::text)$$,
  'firma yetkilisi kendi firmasının adresini ve kodunu okur, başkasınınkini görmez');
select is_empty($$select 1 from public.firms where short_code = 'D3N1Z0'$$, 'başka firmanın kodu koda göre de bulunamaz');
select throws_ok($$select public.rotate_firm_qr('00000000-0000-0000-0000-00000000f001')$$, '42501', null,
  'firma yetkilisi kendi firmasının QR''ını da yenileyemez');
update public.firms set qr_token = 'yetkili-denedi' where id = '00000000-0000-0000-0000-00000000f001';
select is(public.firm_login_info('test-aksoy', 'qr-aksoy-0123456789') ->> 'ok', 'true', 'firma yetkilisi QR token''ı doğrudan da değiştiremez (RLS)');

-- ---------------------------------------------------------------------------
-- Catering admin: QR yenileme kodu da yeniler, eskiler geçersiz
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- Dönüş bir ayarda saklanır (rol değişse de okunur)
select set_config('test.rotated', public.rotate_firm_qr('00000000-0000-0000-0000-00000000f001')::text, true);
select ok(
  (current_setting('test.rotated')::jsonb ->> 'qr_token') ~ '^[0-9a-f]{32}$'
    and (current_setting('test.rotated')::jsonb ->> 'short_code') ~ '^[0-9A-HJKMNP-TV-Z]{6}$'
    and (current_setting('test.rotated')::jsonb ->> 'short_code') <> '7Q4X9M',
  'yenileme yeni token ve yeni kod döner');
select is(
  current_setting('test.rotated')::jsonb,
  (select jsonb_build_object('qr_token', qr_token, 'short_code', short_code) from public.firms where slug = 'test-aksoy'),
  'dönen değerler kaydedilenle aynı');
select is(public.firm_login_info('test-aksoy', 'qr-aksoy-0123456789'), '{"ok": false, "error": "invalid"}'::jsonb,
  'eski QR geçersiz');
select is(public.firm_code_login('7Q4X9M'), '{"ok": false, "error": "invalid"}'::jsonb, 'eski kod geçersiz');
select is(
  public.firm_code_login(current_setting('test.rotated')::jsonb ->> 'short_code') ->> 'qr_token',
  current_setting('test.rotated')::jsonb ->> 'qr_token',
  'yeni kod yeni QR''a götürür');
select throws_ok($$select public.rotate_firm_qr('00000000-0000-0000-0000-0000000000ff')$$, 'P0001', null,
  'olmayan firma: firm_not_found');

-- Token başka yoldan (doğrudan update) değişse de kod yenilenir
select set_config('test.nova_code', (select short_code from public.firms where id = '00000000-0000-0000-0000-00000000f003'), true);
update public.firms set qr_token = 'elle-yenilendi-0123456789' where id = '00000000-0000-0000-0000-00000000f003';
select isnt(
  (select short_code from public.firms where id = '00000000-0000-0000-0000-00000000f003'),
  current_setting('test.nova_code'),
  'token doğrudan değişince de kod yenilenir');
select set_config('test.nova_code', (select short_code from public.firms where id = '00000000-0000-0000-0000-00000000f003'), true);
update public.firms set name = 'Nova Yazılım A.Ş.', quota = 12 where id = '00000000-0000-0000-0000-00000000f003';
select is(
  (select short_code from public.firms where id = '00000000-0000-0000-0000-00000000f003'),
  current_setting('test.nova_code'),
  'başka alan değişince kod aynı kalır');
select throws_like(
  $$update public.firms set short_code = 'AAAAAA' where id = '00000000-0000-0000-0000-00000000f003'$$,
  '%doğrudan değiştirilemez%', 'kod QR yenilenmeden doğrudan değiştirilemez');
-- A rotation is audited as {"qr_token": {}} (#144); the token value itself is never stored.
select is(
  (select count(*) from public.settings_audit
   where table_name = 'firms' and changes ? 'qr_token' and changes -> 'qr_token' <> '{}'::jsonb), 0::bigint,
  'the QR token value never enters the audit');

reset role;
select ok(has_function_privilege('anon', 'public.firm_code_login(text)', 'execute'), 'anon koddan adresi çözebilir');
select ok(not has_function_privilege('anon', 'app.random_firm_code()', 'execute'), 'üretici API''ye kapalı');
select ok(not has_table_privilege('anon', 'app.firm_code_attempts', 'select'), 'deneme kaydı API''ye kapalı');

select * from finish();
rollback;
