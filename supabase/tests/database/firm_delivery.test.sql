-- #43 firma teslim saati. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');

select has_column('public', 'firms', 'delivery_time', 'firms.delivery_time var');

select lives_ok(
  $$insert into public.firms (id, name, slug, package_id, delivery_time, cutoff_time)
    values ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', '12:00', '11:00')$$,
  'teslim 12:00, kapanış 11:00 kaydedilir');

select throws_ok(
  $$update public.firms set cutoff_time = '12:00' where id = '00000000-0000-0000-0000-00000000f001'$$,
  '23514', null, 'kapanış teslim saatinden önce olmalı');

select lives_ok(
  $$insert into public.firms (id, name, slug, package_id, delivery_time)
    values ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', '15:00')$$,
  'yalnızca teslim saati girilebilir');

select is(
  public.effective_cutoff('00000000-0000-0000-0000-00000000f002'),
  (select default_cutoff_time from public.tenant_settings where id),
  'kapanış boşsa tenant varsayılanı');
select ok(false, 'bilerek kırık test');

select * from finish();
rollback;
