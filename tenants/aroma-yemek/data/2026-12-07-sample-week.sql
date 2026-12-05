-- #182 Sample data for the Aroma Yemek live project: the customer's own weekly list (7-12 December 2026),
-- two sample packages, Saturday 12 December as a service day and the landing contact details (draft).
--
-- Source: knowledge/raw/2026-12-05-customer-weekly-list.md (customer list and contact details), owner
-- instructions of 5 December 2026. Dish names are normalised from the customer's spreadsheet; readings that
-- need the customer's confirmation are listed in knowledge/wiki/open-questions.md.
--
-- Data only: no schema change. Runs as `postgres` (SQL editor / maintenance session) and goes through the
-- same tables and triggers as the admin app. No guard is bypassed (no app.bypass_* setting is used).
--
-- Idempotent and additive. Running it again changes nothing. Existing rows are never updated or deleted:
--   - categories: the four seeded categories are used as they are; the script only checks that they exist.
--   - dishes:     matched by normalised Turkish name + category among active dishes; inserted when missing.
--   - packages:   matched by normalised Turkish name; inserted when missing. Rules are written only for a
--                 package that has no rules yet.
--   - menus:      a (package, week) menu is filled and published only when it does not exist yet or is an
--                 empty draft, exactly like the admin screen (create draft -> add items -> publish).
--   - service day, landing address/map link and contact card: written only when not set yet.
--
-- Must run before Saturday 12 December 2026 (the service calendar refuses past days). The landing is NOT
-- published: the changes stay as unpublished drafts until someone presses "Publish" in the admin.

begin;

-- ---------------------------------------------------------------------------
-- Categories: the seeded four are required (see the PR for why no category is added).
-- ---------------------------------------------------------------------------
do $$
begin
  if (select count(*) from public.categories where key in ('soup', 'main', 'side', 'dessert')) <> 4 then
    raise exception 'Expected the seeded categories soup, main, side and dessert';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dishes: every item of the list once (Turkish name, English name, conservative tags, no allergens).
-- ---------------------------------------------------------------------------
create temp table sample_dishes (
  category_key text not null,
  name_tr text not null,
  name_en text not null,
  tags text[] not null
) on commit drop;

insert into sample_dishes (category_key, name_tr, name_en, tags) values
  -- Soups
  ('soup', 'Mercimek Çorbası', 'Red Lentil Soup', '{}'),
  ('soup', 'Ezogelin Çorbası', 'Ezogelin Soup', '{}'),
  ('soup', 'Anadolu Çorbası', 'Anatolian Soup', '{}'),
  ('soup', 'Havuçlu Şehriye Çorbası', 'Carrot and Vermicelli Soup', '{}'),
  ('soup', 'Etli Çorba', 'Meat Soup', '{}'),
  ('soup', 'Yeşil Mercimekli Erişteli Çorba', 'Green Lentil and Noodle Soup', '{}'),
  ('soup', 'Düğün Çorbası', 'Wedding Soup', '{}'),
  -- Main courses: legumes, daily dishes, chicken, meatballs, vegetables, Saturday wraps
  ('main', 'Kuru Fasulye', 'White Bean Stew', '{}'),
  ('main', 'Barbunya', 'Borlotti Bean Stew', '{}'),
  ('main', 'Nohut Yemeği', 'Chickpea Stew', '{}'),
  ('main', 'Ciğer', 'Liver', '{}'),
  ('main', 'Musakka', 'Moussaka', '{}'),
  ('main', 'Barbekü Soslu Tavuk', 'Chicken in Barbecue Sauce', '{}'),
  ('main', 'Tavuk Sarma', 'Stuffed Chicken Rolls', '{}'),
  ('main', 'Salçalı Baget', 'Chicken Drumsticks in Tomato Sauce', '{}'),
  ('main', 'Beşamel Soslu Tavuk', 'Chicken in Béchamel Sauce', '{}'),
  ('main', 'Tavuk Fajita', 'Chicken Fajita', '{}'),
  ('main', 'Tavuk Sote', 'Chicken Sauté', '{}'),
  ('main', 'Kuru Köfte', 'Pan-Fried Meatballs', '{}'),
  ('main', 'İstim Köfte', 'Aubergine-Wrapped Meatballs', '{}'),
  ('main', 'Ekşili Köfte', 'Meatballs in Lemon Sauce', '{}'),
  ('main', 'İzmir Köfte', 'İzmir Meatballs', '{}'),
  ('main', 'Beğendili Köfte', 'Meatballs with Aubergine Purée', '{}'),
  ('main', 'Ispanak Yemeği', 'Spinach Stew', '{}'),
  ('main', 'Kapuska', 'Cabbage Stew', '{}'),
  ('main', 'Karnabahar Pane', 'Breaded Cauliflower', '{vegetarian}'),
  ('main', 'Brokoli Yemeği', 'Broccoli Stew', '{}'),
  ('main', 'Taze Fasulye', 'Green Bean Stew', '{}'),
  ('main', 'Beşamel Soslu Sebze', 'Vegetables in Béchamel Sauce', '{vegetarian}'),
  ('main', 'Adana Dürüm', 'Adana Kebab Wrap', '{spicy}'),
  ('main', 'Urfa Dürüm', 'Urfa Kebab Wrap', '{}'),
  ('main', 'Tavuk Dürüm', 'Chicken Wrap', '{}'),
  -- Sides: rice and pasta, yoghurt dishes, salad, cold dishes (meze)
  ('side', 'Pirinç Pilavı', 'Rice Pilaf', '{}'),
  ('side', 'Bulgur Pilavı', 'Bulgur Pilaf', '{}'),
  ('side', 'Makarna', 'Pasta', '{}'),
  ('side', 'Fırın Makarna', 'Baked Pasta', '{}'),
  ('side', 'Cacık', 'Cacık (Yoghurt with Cucumber)', '{vegetarian}'),
  ('side', 'Yoğurt', 'Yoghurt', '{vegetarian}'),
  ('side', 'Mevsim Salata', 'Seasonal Salad', '{vegetarian}'),
  ('side', 'Semizotu Salatası', 'Purslane Salad', '{vegetarian}'),
  ('side', 'Piyaz', 'White Bean Salad', '{vegetarian}'),
  ('side', 'Ezme', 'Tomato and Pepper Ezme', '{vegetarian}'),
  ('side', 'Havuç Tarator', 'Carrot Tarator', '{vegetarian}'),
  ('side', 'Kapya Biber', 'Red Pepper Meze', '{vegetarian}'),
  ('side', 'Soğan Mezesi', 'Onion Meze', '{vegetarian}'),
  ('side', 'Yoğurtlu Pancar', 'Beetroot with Yoghurt', '{vegetarian}'),
  ('side', 'Garnitür', 'Garnish Plate', '{}'),
  ('side', 'Yoğurtlu Ispanak', 'Spinach with Yoghurt', '{vegetarian}'),
  ('side', 'Humus', 'Hummus', '{vegetarian}'),
  ('side', 'Karışık Turşu', 'Mixed Pickles', '{vegan}'),
  -- Desserts: the list only says "TATLI"; traditional desserts as samples (owner's instruction), plus fruit
  ('dessert', 'Sütlaç', 'Rice Pudding', '{vegetarian}'),
  ('dessert', 'Kazandibi', 'Caramelised Milk Pudding', '{}'),
  ('dessert', 'Tulumba', 'Tulumba (Syrup-Soaked Fried Dough)', '{vegetarian}'),
  ('dessert', 'Baklava', 'Baklava', '{vegetarian}'),
  ('dessert', 'Mevsim Meyvesi', 'Seasonal Fruit', '{vegan}');

insert into public.dishes (category_id, name_i18n, tags)
select c.id, jsonb_build_object('tr', s.name_tr, 'en', s.name_en), s.tags
from sample_dishes s
join public.categories c on c.key = s.category_key
where not exists (
  select 1
  from public.dishes d
  where d.category_id = c.id
    and d.is_active
    and public.normalize_name(d.name_i18n ->> 'tr') = public.normalize_name(s.name_tr)
);

-- ---------------------------------------------------------------------------
-- Packages and rules. option_count = options the list offers per weekday (Monday-Friday) in the category.
-- ---------------------------------------------------------------------------
create temp table sample_packages (
  name_tr text not null,
  name_en text not null,
  description_tr text not null,
  description_en text not null,
  position smallint not null
) on commit drop;

insert into sample_packages values
  ('Standart Menü', 'Standard Menu', 'Çorba, ana yemek, yardımcı ve tatlı', 'Soup, main course, side and dessert', 1),
  ('Ekonomik Menü', 'Economy Menu', 'Çorba, ana yemek ve yardımcı', 'Soup, main course and side', 2);

create temp table sample_rules (package_tr text not null, category_key text not null, option_count smallint not null)
on commit drop;

insert into sample_rules values
  ('Standart Menü', 'soup', 2),
  ('Standart Menü', 'main', 6),
  ('Standart Menü', 'side', 7),
  ('Standart Menü', 'dessert', 1),
  ('Ekonomik Menü', 'soup', 2),
  ('Ekonomik Menü', 'main', 6),
  ('Ekonomik Menü', 'side', 7);

-- New packages go after the existing ones.
insert into public.packages (name_i18n, description_i18n, sort)
select
  jsonb_build_object('tr', s.name_tr, 'en', s.name_en),
  jsonb_build_object('tr', s.description_tr, 'en', s.description_en),
  (select coalesce(max(p.sort), 0) from public.packages p) + s.position
from sample_packages s
where not exists (
  select 1 from public.packages p
  where public.normalize_name(p.name_i18n ->> 'tr') = public.normalize_name(s.name_tr)
);

-- The package each sample name resolves to (the oldest one if the name is not unique).
create temp table sample_package_ids on commit drop as
select distinct on (s.name_tr) s.name_tr, p.id as package_id
from sample_packages s
join public.packages p on public.normalize_name(p.name_i18n ->> 'tr') = public.normalize_name(s.name_tr)
order by s.name_tr, p.created_at, p.id;

insert into public.package_rules (package_id, category_id, option_count, pick_count)
select pi.package_id, c.id, r.option_count, 1
from sample_rules r
join sample_package_ids pi on pi.name_tr = r.package_tr
join public.categories c on c.key = r.category_key
where not exists (select 1 from public.package_rules x where x.package_id = pi.package_id);

-- ---------------------------------------------------------------------------
-- Saturday 12 December is a service day (the default workdays stay Monday-Friday).
-- ---------------------------------------------------------------------------
insert into public.service_days (day, is_open, note)
values ('2026-12-12', true, 'Cumartesi servisi (müşterinin haftalık listesi)')
on conflict (day) do nothing;

-- ---------------------------------------------------------------------------
-- Weekly menu 2026-12-07 for each sample package (rows of the list, top to bottom, per day).
-- day: 0 = Monday ... 5 = Saturday. A package gets the items of the categories it has rules for.
-- ---------------------------------------------------------------------------
create temp table sample_menu (day smallint not null, category_key text not null, name_tr text not null, sort smallint not null)
on commit drop;

insert into sample_menu (day, category_key, name_tr, sort) values
  -- Monday 7 December
  (0, 'soup', 'Mercimek Çorbası', 1), (0, 'soup', 'Anadolu Çorbası', 2),
  (0, 'main', 'Kuru Fasulye', 1), (0, 'main', 'Ciğer', 2), (0, 'main', 'Musakka', 3),
  (0, 'main', 'Barbekü Soslu Tavuk', 4), (0, 'main', 'Kuru Köfte', 5), (0, 'main', 'Kapuska', 6),
  (0, 'side', 'Pirinç Pilavı', 1), (0, 'side', 'Makarna', 2), (0, 'side', 'Cacık', 3), (0, 'side', 'Yoğurt', 4),
  (0, 'side', 'Mevsim Salata', 5), (0, 'side', 'Semizotu Salatası', 6), (0, 'side', 'Piyaz', 7),
  (0, 'dessert', 'Sütlaç', 1),
  -- Tuesday 8 December
  (1, 'soup', 'Ezogelin Çorbası', 1), (1, 'soup', 'Havuçlu Şehriye Çorbası', 2),
  (1, 'main', 'Barbunya', 1), (1, 'main', 'Ciğer', 2), (1, 'main', 'Musakka', 3),
  (1, 'main', 'Tavuk Sarma', 4), (1, 'main', 'İstim Köfte', 5), (1, 'main', 'Karnabahar Pane', 6),
  (1, 'side', 'Pirinç Pilavı', 1), (1, 'side', 'Bulgur Pilavı', 2), (1, 'side', 'Cacık', 3), (1, 'side', 'Yoğurt', 4),
  (1, 'side', 'Mevsim Salata', 5), (1, 'side', 'Ezme', 6), (1, 'side', 'Havuç Tarator', 7),
  (1, 'dessert', 'Kazandibi', 1),
  -- Wednesday 9 December
  (2, 'soup', 'Mercimek Çorbası', 1), (2, 'soup', 'Etli Çorba', 2),
  (2, 'main', 'Nohut Yemeği', 1), (2, 'main', 'Ciğer', 2), (2, 'main', 'Musakka', 3),
  (2, 'main', 'Salçalı Baget', 4), (2, 'main', 'Ekşili Köfte', 5), (2, 'main', 'Brokoli Yemeği', 6),
  (2, 'side', 'Pirinç Pilavı', 1), (2, 'side', 'Fırın Makarna', 2), (2, 'side', 'Cacık', 3), (2, 'side', 'Yoğurt', 4),
  (2, 'side', 'Mevsim Salata', 5), (2, 'side', 'Kapya Biber', 6), (2, 'side', 'Soğan Mezesi', 7),
  (2, 'dessert', 'Tulumba', 1),
  -- Thursday 10 December
  (3, 'soup', 'Ezogelin Çorbası', 1), (3, 'soup', 'Yeşil Mercimekli Erişteli Çorba', 2),
  (3, 'main', 'Kuru Fasulye', 1), (3, 'main', 'Ciğer', 2), (3, 'main', 'Musakka', 3),
  (3, 'main', 'Beşamel Soslu Tavuk', 4), (3, 'main', 'İzmir Köfte', 5), (3, 'main', 'Taze Fasulye', 6),
  (3, 'side', 'Pirinç Pilavı', 1), (3, 'side', 'Bulgur Pilavı', 2), (3, 'side', 'Cacık', 3), (3, 'side', 'Yoğurt', 4),
  (3, 'side', 'Mevsim Salata', 5), (3, 'side', 'Yoğurtlu Pancar', 6), (3, 'side', 'Garnitür', 7),
  (3, 'dessert', 'Baklava', 1),
  -- Friday 11 December
  (4, 'soup', 'Mercimek Çorbası', 1), (4, 'soup', 'Düğün Çorbası', 2),
  (4, 'main', 'Nohut Yemeği', 1), (4, 'main', 'Ciğer', 2), (4, 'main', 'Musakka', 3),
  (4, 'main', 'Tavuk Fajita', 4), (4, 'main', 'Beğendili Köfte', 5), (4, 'main', 'Beşamel Soslu Sebze', 6),
  (4, 'side', 'Pirinç Pilavı', 1), (4, 'side', 'Makarna', 2), (4, 'side', 'Cacık', 3), (4, 'side', 'Yoğurt', 4),
  (4, 'side', 'Mevsim Salata', 5), (4, 'side', 'Yoğurtlu Ispanak', 6), (4, 'side', 'Humus', 7),
  (4, 'dessert', 'Sütlaç', 1),
  -- Saturday 12 December: one soup, wraps, fruit as a dessert option (as in the customer's list)
  (5, 'soup', 'Ezogelin Çorbası', 1),
  (5, 'main', 'Kuru Fasulye', 1), (5, 'main', 'Ciğer', 2), (5, 'main', 'Musakka', 3),
  (5, 'main', 'Tavuk Sote', 4), (5, 'main', 'Ispanak Yemeği', 5),
  (5, 'main', 'Adana Dürüm', 6), (5, 'main', 'Urfa Dürüm', 7), (5, 'main', 'Tavuk Dürüm', 8),
  (5, 'side', 'Pirinç Pilavı', 1), (5, 'side', 'Bulgur Pilavı', 2), (5, 'side', 'Cacık', 3), (5, 'side', 'Yoğurt', 4),
  (5, 'side', 'Mevsim Salata', 5), (5, 'side', 'Karışık Turşu', 6),
  (5, 'dessert', 'Kazandibi', 1), (5, 'dessert', 'Mevsim Meyvesi', 2);

-- Every menu row must resolve to exactly one active dish of its category.
create temp table sample_menu_dishes on commit drop as
select distinct on (m.day, m.category_key, m.name_tr)
  m.day, m.category_key, m.name_tr, m.sort, c.id as category_id, d.id as dish_id
from sample_menu m
join public.categories c on c.key = m.category_key
join public.dishes d
  on d.category_id = c.id
 and d.is_active
 and public.normalize_name(d.name_i18n ->> 'tr') = public.normalize_name(m.name_tr)
order by m.day, m.category_key, m.name_tr, d.created_at, d.id;

do $$
begin
  if (select count(*) from sample_menu_dishes) <> (select count(*) from sample_menu) then
    raise exception 'Some menu rows do not resolve to an active dish';
  end if;
end;
$$;

-- 1. Create the week as a draft when it does not exist (admin: "ensureMenu").
insert into public.weekly_menus (package_id, week_start)
select pi.package_id, date '2026-12-07'
from sample_package_ids pi
where not exists (
  select 1 from public.weekly_menus wm where wm.package_id = pi.package_id and wm.week_start = date '2026-12-07'
);

-- Only empty drafts are filled: a week someone already planned or published is left alone.
create temp table sample_targets on commit drop as
select wm.id as weekly_menu_id, wm.package_id
from public.weekly_menus wm
join sample_package_ids pi on pi.package_id = wm.package_id
where wm.week_start = date '2026-12-07'
  and wm.status = 'draft'
  and not exists (select 1 from public.menu_items mi where mi.weekly_menu_id = wm.id);

-- 2. Add the items of the categories the package offers (admin: "addItem").
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id, sort)
select t.weekly_menu_id, date '2026-12-07' + md.day, md.category_id, md.dish_id, md.sort
from sample_targets t
join public.package_rules pr on pr.package_id = t.package_id
join sample_menu_dishes md on md.category_id = pr.category_id;

-- 3. Publish (admin: "publish"; the trigger sets published_at on the server).
update public.weekly_menus wm
set status = 'published'
from sample_targets t
where wm.id = t.weekly_menu_id;

-- ---------------------------------------------------------------------------
-- Landing (draft only): address, map link and an order contact card. No phone number was given.
-- ---------------------------------------------------------------------------
update public.landing_settings
set address = 'Seyrantepe Mah., Kuğu Sk. No: 3/A, 34418 Kağıthane/İstanbul'
where id and nullif(btrim(address), '') is null;

update public.landing_settings
set map_url = 'https://www.google.com/maps/search/?api=1&query=41.0983759%2C28.989761&query_place_id=ChIJh397b4O2yhQRmmfkIC1XMDs'
where id and nullif(btrim(map_url), '') is null;

insert into public.landing_contacts (full_name, title_i18n, email, sort)
select
  'Aroma Yemek',
  '{"tr": "Sipariş ve iletişim", "en": "Orders and enquiries"}'::jsonb,
  'dgtmbl@gmail.com',
  (select coalesce(max(c.sort) + 1, 0) from public.landing_contacts c)
where not exists (select 1 from public.landing_contacts c where lower(c.email) = 'dgtmbl@gmail.com');

commit;

-- ---------------------------------------------------------------------------
-- Read-only summary of the result.
-- ---------------------------------------------------------------------------
select
  p.name_i18n ->> 'tr' as package,
  wm.status,
  wm.published_at is not null as has_published_at,
  (select count(*) from public.menu_items mi where mi.weekly_menu_id = wm.id) as items,
  (select string_agg(c.key || '=' || pr.option_count, ', ' order by c.sort)
     from public.package_rules pr join public.categories c on c.id = pr.category_id
    where pr.package_id = p.id) as rules,
  public.is_service_day(date '2026-12-12') as saturday_open,
  (select ls.address from public.landing_settings ls where ls.id) as landing_address
from public.packages p
join public.weekly_menus wm on wm.package_id = p.id and wm.week_start = date '2026-12-07'
where public.normalize_name(p.name_i18n ->> 'tr') in (public.normalize_name('Standart Menü'), public.normalize_name('Ekonomik Menü'))
order by p.sort;
