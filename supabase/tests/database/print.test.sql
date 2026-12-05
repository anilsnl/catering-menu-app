-- #18 / #41 mutfak dökümü ve kutu etiketi verisi. Çalıştırma: `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

create temp table k as
select
  date_trunc('week', now() at time zone 'Europe/Istanbul')::date + 14 as mon,
  (select id from public.categories where key = 'main') as c_main,
  (select id from public.categories where key = 'soup') as c_soup;
grant select on k to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'yetkili@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.dishes (id, category_id, name_i18n, allergens) values
  ('00000000-0000-0000-0000-00000000d001', (select c_main from k), '{"tr":"Nohut"}', '{}'),
  ('00000000-0000-0000-0000-00000000d002', (select c_main from k), '{"tr":"Hünkâr beğendi"}', '{milk}'),
  ('00000000-0000-0000-0000-00000000d003', (select c_soup from k), '{"tr":"Tarhana"}', '{gluten}');
-- Teslim sırası: Bereket 11:45, Aksoy 15:00, Kuzey teslim saatsiz (sona düşer)
insert into public.firms (id, name, slug, package_id, quota, delivery_time, cutoff_time) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, '15:00', '14:00'),
  ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', 10, '11:45', '10:45'),
  ('00000000-0000-0000-0000-00000000f003', 'Kuzey Mimarlık', 'test-kuzey', '00000000-0000-0000-0000-00000000a001', 10, null, null);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Şahin', '1001'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Ayşe', 'Sarı', '1002'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Çelik', '1003'),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-00000000f001', 'Cem', 'Can', '1004'),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-00000000f001', 'Seçmeyen', 'Kişi', '1005'),
  ('00000000-0000-0000-0000-00000000e006', '00000000-0000-0000-0000-00000000f002', 'Zeynep', 'Ak', '1006');

-- Selections count only for dishes on the published menu (#151).
insert into public.weekly_menus (id, package_id, week_start, status) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a001', (select mon from k), 'published');
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id)
  select '00000000-0000-0000-0000-0000000000b1', (select mon from k), c, d::uuid from (values
  ((select c_main from k), '00000000-0000-0000-0000-00000000d001'),
  ((select c_main from k), '00000000-0000-0000-0000-00000000d002'),
  ((select c_soup from k), '00000000-0000-0000-0000-00000000d003')
) v(c, d);
set local app.bypass_selection_rules = 'on';
insert into public.selections (employee_id, day, category_id, dish_id)
  select e, (select mon from k), c, d from (values
  ('00000000-0000-0000-0000-00000000e001'::uuid, (select c_main from k), '00000000-0000-0000-0000-00000000d001'::uuid),
  ('00000000-0000-0000-0000-00000000e001', (select c_soup from k), '00000000-0000-0000-0000-00000000d003'),
  ('00000000-0000-0000-0000-00000000e002', (select c_main from k), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-00000000e003', (select c_main from k), '00000000-0000-0000-0000-00000000d002'),
  ('00000000-0000-0000-0000-00000000e004', (select c_main from k), '00000000-0000-0000-0000-00000000d001'),
  ('00000000-0000-0000-0000-00000000e006', (select c_main from k), '00000000-0000-0000-0000-00000000d001')
) v(e, c, d);
reset app.bypass_selection_rules;

-- Catering admin
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select results_eq(
  $$select slug, boxes::int from public.print_firms((select mon from k)) where slug like 'test-%' order by delivery_order$$,
  $$values ('test-bereket', 1), ('test-aksoy', 4), ('test-kuzey', 0)$$,
  'firmalar teslim sırasıyla; teslim saati olmayan sona; kutu = seçim yapan çalışan');
select is(
  (select bool_and(not is_closed) from public.print_firms((select mon from k)) where slug like 'test-%'),
  true, 'gelecek gün için firmalar açık');
select is(
  (select bool_and(is_closed) from public.print_firms(((now() at time zone 'Europe/Istanbul')::date - 1)) where slug like 'test-%'),
  true, 'geçmiş gün için firmalar kapalı');

select results_eq(
  $$select last_name, firm_seq::int, firm_total::int from public.print_selections((select mon from k), array['00000000-0000-0000-0000-00000000f001'::uuid])$$,
  $$values ('Can', 1, 4), ('Çelik', 2, 4), ('Sarı', 3, 4), ('Şahin', 4, 4)$$,
  'firma içinde Türk alfabesine göre soyad sırası; seçim yapmayan yok; firma filtresi');
select results_eq(
  $$select firm_name from public.print_selections((select mon from k)) group by firm_name, delivery_order order by delivery_order$$,
  $$values ('Bereket Tekstil'), ('Aksoy Lojistik')$$,
  'filtresiz: kapsam tüm firmalar, teslim sırasıyla');
select is(
  (select picks from public.print_selections((select mon from k)) where last_name = 'Şahin'),
  '{"main": {"dish_id": "00000000-0000-0000-0000-00000000d001", "name_i18n": {"tr": "Nohut"}}, "soup": {"dish_id": "00000000-0000-0000-0000-00000000d003", "name_i18n": {"tr": "Tarhana"}}}'::jsonb,
  'seçimler kategori anahtarıyla');

select results_eq(
  $$select dish_id, firm_id, portions::int from public.print_portions((select mon from k)) order by category_sort, dish_id, firm_id$$,
  $$values
    ('00000000-0000-0000-0000-00000000d003'::uuid, '00000000-0000-0000-0000-00000000f001'::uuid, 1),
    ('00000000-0000-0000-0000-00000000d001'::uuid, '00000000-0000-0000-0000-00000000f001'::uuid, 2),
    ('00000000-0000-0000-0000-00000000d001'::uuid, '00000000-0000-0000-0000-00000000f002'::uuid, 1),
    ('00000000-0000-0000-0000-00000000d002'::uuid, '00000000-0000-0000-0000-00000000f001'::uuid, 2)$$,
  'porsiyonlar yemek × firma');
select is(
  (select sum(portions)::int from public.print_portions((select mon from k), array['00000000-0000-0000-0000-00000000f002'::uuid])),
  1, 'porsiyonlarda firma filtresi');
select is(
  (select allergens from public.print_portions((select mon from k)) where dish_id = '00000000-0000-0000-0000-00000000d002' limit 1),
  array['milk'], 'porsiyonlarda alerjen (mutfak dökümü için)');

-- Firma yetkilisi ve anonim çıktı alamaz
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select * from public.print_selections((select mon from k))$$, '42501', null, 'firma yetkilisi etiket verisini alamaz');
reset role;
set local role anon;
select throws_ok($$select * from public.print_firms(current_date)$$, '42501', null, 'anonim çıktı verisini alamaz');

reset role;
select * from finish();
rollback;
