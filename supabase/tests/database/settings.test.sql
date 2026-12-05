-- #19 ayar değişikliği kaydı ve servis takvimi. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10);
update public.tenant_settings set default_workdays = '{1,2,3,4,5}', default_cutoff_time = '10:30' where id;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

update public.tenant_settings set default_cutoff_time = '11:00' where id;
select results_eq(
  $$select table_name, action, actor, changes from public.settings_audit where table_name = 'tenant_settings' order by id desc limit 1$$,
  $$values ('tenant_settings'::text, 'update'::text, '00000000-0000-0000-0000-0000000000a1'::uuid,
            '{"default_cutoff_time": {"old": "10:30:00", "new": "11:00:00"}}'::jsonb)$$,
  'ayar değişikliği kim ve ne değişti bilgisiyle kaydedilir');

update public.tenant_settings set default_cutoff_time = '11:00' where id;
select is((select count(*)::int from public.settings_audit where table_name = 'tenant_settings' and actor = '00000000-0000-0000-0000-0000000000a1'), 1,
  'değeri değiştirmeyen güncelleme kaydedilmez');

-- Calendar: May 2094 (same calendar as May 2027, always in the future for the past-day lock, #153).
-- Saturday 1 May is opened, Wednesday 19 May is closed.
insert into public.service_days (day, is_open, note) values
  ('2094-05-01', true, 'Telafi günü'), ('2094-05-19', false, 'Bayram');
delete from public.service_days where day = '2094-05-01';
insert into public.service_days (day, is_open, note) values ('2094-05-01', true, 'Telafi günü');

select is((select count(*)::int from public.settings_audit where table_name = 'service_days'), 4,
  'servis günü ekleme ve silme kaydedilir');
select is((select changes from public.settings_audit where table_name = 'service_days' and action = 'delete'),
  '{"day": {"old": "2094-05-01", "new": null}, "is_open": {"old": true, "new": null}, "note": {"old": "Telafi günü", "new": null}}'::jsonb,
  'silmede eski değerler saklanır');

update public.firms set quota = 12 where id = '00000000-0000-0000-0000-00000000f001';
select is((select changes from public.settings_audit where table_name = 'firms' order by id desc limit 1),
  '{"quota": {"old": 10, "new": 12}}'::jsonb, 'firma kontenjanı değişikliği kaydedilir');

select results_eq(
  $$select day, is_open, source, coalesce(note, '') from public.service_calendar('2094-05-10') where day in ('2094-05-01', '2094-05-02', '2094-05-03', '2094-05-19')$$,
  $$values ('2094-05-01'::date, true, 'override'::text, 'Telafi günü'::text),
           ('2094-05-02', false, 'default', ''),
           ('2094-05-03', true, 'default', ''),
           ('2094-05-19', false, 'override', 'Bayram')$$,
  'takvim: varsayılan iş günleri ve gün bazında istisnalar');
select is((select count(*)::int from public.service_calendar('2094-05-10')), 31, 'takvim ayın bütün günlerini döner');
select is((select count(*)::int from public.service_calendar('2094-05-10') where is_open), 21,
  'May 2094: 21 weekdays - 1 holiday + 1 make-up day = 21 open days');

-- Firma yetkilisi
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is_empty('select 1 from public.settings_audit', 'firma yetkilisi ayar kaydını göremez');
select throws_ok(
  $$insert into public.settings_audit (table_name, action, changes) values ('x', 'update', '{}')$$,
  '42501', null, 'kayıt elle yazılamaz');

reset role;
select * from finish();
rollback;
