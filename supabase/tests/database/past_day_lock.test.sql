-- #100 Geçmiş gün kilidi: servis takviminde geçmiş günlerin açık/kapalı durumu sunucuda değişmez;
-- varsayılan iş günleri değişince geçmiş günler eski kurala sabitlenir (mutabakat değişmez).
-- Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

update public.tenant_settings
set default_workdays = '{1,2,3,4,5}', timezone = 'Europe/Istanbul', selection_retention_months = 24
where id;

-- mon: bu haftanın Pazartesi'si. Geçen hafta (ilk menü haftası, mon-7): Çarşamba mon-5, Perşembe mon-4,
-- Cumartesi mon-2.
create temp table k as
select
  (now() at time zone 'Europe/Istanbul')::date as today,
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date as mon,
  (select id from public.categories where key = 'main') as c_main;
grant select on k to public;
create temp table h (hint text);
grant all on h to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n, allergens) values
  ('00000000-0000-0000-0000-00000000d001', (select c_main from k), '{"tr":"Nohut"}', '{}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Şahin', '1001'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Sarı', '1002');

-- Geçen haftanın menüsü ve Çarşamba seçimi (sistemin kullanılmaya başladığı hafta)
set local app.bypass_menu_lock = 'on';
insert into public.weekly_menus (package_id, week_start, status)
values ('00000000-0000-0000-0000-00000000a001', (select mon - 7 from k), 'draft');
reset app.bypass_menu_lock;
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id)
values ('00000000-0000-0000-0000-00000000e001', (select mon - 5 from k), (select c_main from k), '00000000-0000-0000-0000-00000000d001');
reset app.bypass_selection_rules;

-- Bakım (postgres + açık ayar): geçen haftanın Perşembe'si resmi tatil olarak kapatılmıştı
set local app.bypass_past_day = 'on';
insert into public.service_days (day, is_open) values ((select mon - 4 from k), false);
reset app.bypass_past_day;

-- İş günleri değişmeden önceki geçmiş mutabakat (Çarşamba ve Cumartesi'nin ayları)
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
create temp table rec_before as
select r.day, r.selected_employees, r.active_employees, r.not_selected
from k, lateral (
  select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', k.mon - 5)
  union
  select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', k.mon - 2)
) r
where r.day < k.today;
grant select on rec_before to public;

set local role authenticated;

-- Geçmiş gün değiştirilemez
select throws_ok(
  $$insert into public.service_days (day, is_open) values ((select today - 1 from k), false)$$,
  'P0001', 'The service state of a past day cannot change', 'yesterday cannot be closed');
select throws_ok(
  $$insert into public.service_days (day, is_open) values ((select mon - 2 from k), true)$$,
  'P0001', 'The service state of a past day cannot change', 'a past Saturday cannot be opened');
select throws_ok(
  $$update public.service_days set is_open = true where day = (select mon - 4 from k)$$,
  'P0001', 'The service state of a past day cannot change', 'a past exception cannot be reversed');
select throws_ok(
  $$delete from public.service_days where day = (select mon - 4 from k)$$,
  'P0001', 'The service state of a past day cannot change', 'a past exception cannot be deleted (back to the default)');
select throws_ok(
  $$update public.service_days set day = (select mon + 10 from k) where day = (select mon - 4 from k)$$,
  'P0001', 'The service state of a past day cannot change', 'a past exception cannot be moved to the future');

do $$
declare v text;
begin
  insert into public.service_days (day, is_open) values ((select today - 1 from k), false);
exception when others then
  get stacked diagnostics v = pg_exception_hint;
  insert into h values (v);
end;
$$;
select is((select hint from h), 'past_day', 'arayüz için ipucu: past_day');

select lives_ok(
  $$update public.service_days set note = 'Resmi tatil' where day = (select mon - 4 from k)$$,
  'geçmiş günün notu değiştirilebilir (açık/kapalı aynı kalır)');

-- API kullanıcısı atlatma ayarını açsa da kilit geçerli
set local app.bypass_past_day = 'on';
select throws_ok(
  $$insert into public.service_days (day, is_open) values ((select today - 1 from k), false)$$,
  'P0001', 'The service state of a past day cannot change', 'the bypass only works for the maintenance roles');
reset app.bypass_past_day;

-- Today before its first cutoff can still be closed and reset (#151; the locked side is in selection_basis.test.sql).
-- Every cutoff, seed firms included, is moved to the end of the day through maintenance, which records no lock.
reset role;
set local app.bypass_past_day = 'on';
update public.firms set cutoff_time = null where cutoff_time is not null;
update public.tenant_settings set default_cutoff_time = '23:59:59.999999' where id;
reset app.bypass_past_day;
set local role authenticated;
select lives_ok(
  $$insert into public.service_days (day, is_open) values ((select today from k), false)
    on conflict (day) do update set is_open = false$$,
  'today can be closed before its first cutoff');
select lives_ok(
  $$delete from public.service_days where day = (select today from k)$$,
  'today can go back to the default before its first cutoff');

-- A firm whose cutoff has passed locks today; deleting that firm (it has no selections) does not unlock it.
insert into public.firms (id, name, slug, package_id, quota, cutoff_time) values
  ('00000000-0000-0000-0000-00000000f0e1', 'Erken', 'test-erken', '00000000-0000-0000-0000-00000000a001', 10, '00:00:00');
select throws_ok(
  $$insert into public.service_days (day, is_open) values ((select today from k), false)$$,
  'P0001', null, 'an early firm cutoff locks today');
delete from public.firms where id = '00000000-0000-0000-0000-00000000f0e1';
select throws_ok(
  $$insert into public.service_days (day, is_open) values ((select today from k), false)$$,
  'P0001', null, 'deleting that firm afterwards does not unlock today');

-- Later days are free.
select lives_ok(
  $$insert into public.service_days (day, is_open) values ((select today + 1 from k), false)$$,
  'tomorrow can be closed');
select lives_ok(
  $$delete from public.service_days where day = (select today + 1 from k)$$,
  'tomorrow''s exception can be removed');
select lives_ok(
  $$insert into public.service_days (day, is_open) values ((select mon + 20 from k), true)$$,
  'gelecek gün açılabilir');
select throws_ok(
  $$update public.service_days set day = (select mon - 9 from k) where day = (select mon + 20 from k)$$,
  'P0001', 'The service state of a past day cannot change', 'a future day cannot be moved into the past');

-- Varsayılan iş günleri: Çarşamba çıkıyor, Cumartesi giriyor
update public.tenant_settings set default_workdays = '{1,2,4,5,6}' where id;

select ok(not public.is_service_day((select mon - 2 from k)), 'geçmiş Cumartesi kapalı kalır');
select ok(public.is_service_day((select mon - 5 from k)), 'geçmiş Çarşamba açık kalır');
select results_eq(
  $$select is_open, note from public.service_days where day = (select mon - 4 from k)$$,
  $$values (false, 'Resmi tatil'::text)$$,
  'geçmişteki istisna olduğu gibi kalır');
select is(
  (select count(*)::int from public.service_days where day < (select date_trunc('month', mon - 7)::date from k)), 0,
  'ilk menü haftasının ayından önceki günler sabitlenmez');
select results_eq(
  $$select r.day, r.selected_employees, r.active_employees, r.not_selected
    from k, lateral (
      select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', k.mon - 5)
      union
      select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', k.mon - 2)
    ) r
    where r.day < k.today
    order by 1$$,
  $$select * from rec_before order by 1$$,
  'geçmiş ayların mutabakatı değişmez');

select ok(public.is_service_day((select mon + 12 from k)), 'gelecek Cumartesi yeni kurala göre açık');
select ok(not public.is_service_day((select mon + 9 from k)), 'gelecek Çarşamba yeni kurala göre kapalı');
select is(
  public.is_service_day((select today + 1 from k)),
  extract(isodow from (select today + 1 from k))::smallint = any ('{1,2,4,5,6}'::smallint[]),
  'tomorrow follows the new rule');

select * from finish();
rollback;
