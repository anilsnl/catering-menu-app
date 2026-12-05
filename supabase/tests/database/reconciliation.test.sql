-- #26 günlük mutabakat raporu. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n) values
  ('00000000-0000-0000-0000-00000000d001', (select id from public.categories where key = 'main'), '{"tr":"Nohut"}'),
  ('00000000-0000-0000-0000-00000000d002', (select id from public.categories where key = 'soup'), '{"tr":"Mercimek"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'A', 'Bir', '0001'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'B', 'İki', '0002'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f001', 'C', 'Üç', '0003');
update public.tenant_settings set default_workdays = '{1,2,3,4,5}' where id;
-- May 2094 has the same calendar as May 2027 (1 May is a Saturday) and stays in the future for the
-- past-day lock (#100, #153): Saturday 1 May opened, Wednesday 19 May closed.
insert into public.service_days (day, is_open, note) values ('2094-05-01', true, 'Telafi'), ('2094-05-19', false, 'Bayram')
  on conflict (day) do update set is_open = excluded.is_open;
-- Selections count only for dishes on the published menu (#151).
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', '2094-05-03', 'published');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-0000000000b1', '2094-05-03', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-0000000000b1', '2094-05-03', (select id from public.categories where key = 'soup'), '00000000-0000-0000-0000-00000000d002');
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id) values
  ('00000000-0000-0000-0000-00000000e001', '2094-05-03', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-00000000e002', '2094-05-03', (select id from public.categories where key = 'main'), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-00000000e002', '2094-05-03', (select id from public.categories where key = 'soup'), '00000000-0000-0000-0000-00000000d002');
reset app.bypass_selection_rules;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

select is((select count(*)::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15')), 21,
  'yalnızca servis günleri listelenir');
select ok(exists (select 1 from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15') where day = '2094-05-01'),
  'açılmış hafta sonu günü listede');
select ok(not exists (select 1 from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15') where day in ('2094-05-19', '2094-05-02')),
  'kapalı gün ve hafta sonu listede yok');
select results_eq(
  $$select selected_employees::int, active_employees::int, not_selected::int, is_closed
    from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15') where day = '2094-05-03'$$,
  $$values (2, 3, 1, false)$$,
  'gün satırı: seçen (porsiyon), aktif, seçmeyen, durum');
select is((select sum(selected_employees)::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15')), 2,
  'aylık toplam porsiyon');
select throws_ok(
  $$select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f002', '2094-05-15')$$,
  '42501', null, 'yetkili başka firmanın mutabakatını göremez');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f002', '2094-05-15')), 21,
  'catering admin her firmanın raporunu görür');

reset role;
set local role anon;
select throws_ok($$select * from public.monthly_reconciliation('00000000-0000-0000-0000-00000000f001', '2094-05-15')$$,
  '42501', null, 'anonim göremez');

reset role;
select * from finish();
rollback;
