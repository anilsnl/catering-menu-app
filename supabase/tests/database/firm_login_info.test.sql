-- #20 menü giriş ekranı: QR'daki firma bilgisi (oturumsuz). Çalıştırma: `npx supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, qr_token, logo_path, is_active) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, 'qr-aksoy-0123456789', 'firm-logos/aksoy.webp', true),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, 'qr-deniz-0123456789', null, false);
update public.tenant_settings set kvkk_url = 'https://ornek.test/kvkk' where id;

set local role anon;

select is(
  public.firm_login_info('test-aksoy', 'qr-aksoy-0123456789'),
  '{"ok": true, "firm": {"name": "Aksoy Lojistik", "slug": "test-aksoy", "logo_path": "firm-logos/aksoy.webp"}, "kvkk_url": "https://ornek.test/kvkk"}'::jsonb,
  'doğru QR: firma adı, logosu ve aydınlatma metni bağlantısı');
select is(public.firm_login_info('TEST-AKSOY ', 'qr-aksoy-0123456789') ->> 'ok', 'true', 'slug büyük harf ve boşluktan etkilenmez');
select is(public.firm_login_info('test-aksoy', 'yanlis'), '{"ok": false, "error": "invalid"}'::jsonb, 'yanlış QR: firma bilgisi verilmez');
select is(public.firm_login_info('test-aksoy', null), '{"ok": false, "error": "invalid"}'::jsonb, 'QR yok: geçersiz');
select is(public.firm_login_info('olmayan', 'qr-aksoy-0123456789'), '{"ok": false, "error": "invalid"}'::jsonb, 'başka firmanın QR''ı: geçersiz');
select is(public.firm_login_info('test-deniz', 'qr-deniz-0123456789'), '{"ok": false, "error": "inactive", "firm": {"name": "Deniz Tekstil"}}'::jsonb,
  'pasif firma: doğru QR sahibine açıklayıcı yanıt');
select is(public.firm_login_info('test-deniz', 'yanlis'), '{"ok": false, "error": "invalid"}'::jsonb, 'pasif firma yanlış QR ile ayırt edilmez');

reset role;
select ok(has_function_privilege('anon', 'public.firm_login_info(text, text)', 'execute'), 'anon çağırabilir');

select * from finish();
rollback;
