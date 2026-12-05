-- #99 Firma adresi (slug) ilk kayıttan sonra kilitli: basılı QR'lar /<slug>?q=<token> adresine bağlı.
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create temp table h (hint text);
grant all on h to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select lives_ok(
  $$insert into public.firms (id, name, slug, package_id, quota) values
    ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', 5)$$,
  'yeni firma eklerken adres yazılır');
select throws_ok(
  $$update public.firms set slug = 'test-aksoy-yeni' where id = '00000000-0000-0000-0000-00000000f001'$$,
  'P0001', 'Firma adresi ilk kayıttan sonra değiştirilemez', 'kayıtlı firmanın adresi değiştirilemez');

do $$
begin
  update public.firms set slug = 'test-aksoy-yeni' where id = '00000000-0000-0000-0000-00000000f001';
exception when others then
  declare v text;
  begin
    get stacked diagnostics v = pg_exception_hint;
    insert into h values (v);
  end;
end;
$$;
select is((select hint from h), 'slug_readonly', 'arayüz için ipucu: slug_readonly');

select lives_ok(
  $$update public.firms set name = 'Aksoy Lojistik A.Ş.', slug = 'test-aksoy' where id = '00000000-0000-0000-0000-00000000f001'$$,
  'ad değişir; aynı adresi yeniden yazmak sorun değil');
select is((select slug from public.firms where id = '00000000-0000-0000-0000-00000000f001'), 'test-aksoy',
  'firma adı değişince adres aynı kalır');

-- API kullanıcısı atlatma ayarını açsa da kilit geçerli
set local app.bypass_slug_lock = 'on';
select throws_ok(
  $$update public.firms set slug = 'test-aksoy-yeni' where id = '00000000-0000-0000-0000-00000000f001'$$,
  'P0001', 'Firma adresi ilk kayıttan sonra değiştirilemez', 'atlatma ayarı yalnızca bakım rolünde geçerli');
reset app.bypass_slug_lock;

-- Bakım: postgres oturumunda da açıkça istenmedikçe kilitli
reset role;
select throws_ok(
  $$update public.firms set slug = 'test-aksoy-yeni' where id = '00000000-0000-0000-0000-00000000f001'$$,
  'P0001', 'Firma adresi ilk kayıttan sonra değiştirilemez', 'bakım oturumunda da varsayılan kilitli');
set local app.bypass_slug_lock = 'on';
update public.firms set slug = 'test-aksoy-yeni' where id = '00000000-0000-0000-0000-00000000f001';
reset app.bypass_slug_lock;
select is((select slug from public.firms where id = '00000000-0000-0000-0000-00000000f001'), 'test-aksoy-yeni',
  'bakım atlatmasıyla adres düzeltilebilir');
select is((select changes -> 'slug' from public.settings_audit where table_name = 'firms' order by id desc limit 1),
  '{"old": "test-aksoy", "new": "test-aksoy-yeni"}'::jsonb, 'bakım düzeltmesi de değişiklik kaydına girer');

select * from finish();
rollback;
