-- #182 Sample data for the Aroma Yemek live project: the dishes of the customer's weekly list
-- (7-12 December 2026), two sample packages with rules, and the landing contact details (draft).
--
-- Source: knowledge/raw/2026-12-05-customer-weekly-list.md (customer list and contact details) and
-- knowledge/raw/2026-12-05-sample-data-scope.md (owner: keep dishes and packages only; no sample weekly menu and no
-- Saturday service day in the persisted data). Dish names are normalised from the customer's spreadsheet; readings
-- that need the customer's confirmation are listed in knowledge/wiki/open-questions.md.
--
-- Data only: no schema change. Runs as `postgres` (SQL editor / maintenance session) and goes through the same
-- tables and triggers as the admin app. No guard is bypassed (no app.bypass_* setting is used).
--
-- Idempotent and additive. Running it again changes nothing. Existing rows are never updated or deleted:
--   - categories: the four seeded categories are used as they are; the script only checks that they exist.
--   - dishes:     matched by normalised Turkish name + category among active dishes; inserted when missing.
--   - packages:   matched by normalised Turkish name; inserted when missing. Rules are written only for a
--                 package that has no rules yet.
--   - landing address/map link and contact card: written only when not set yet.
--
-- The landing is NOT published: the changes stay as unpublished drafts until someone presses "Publish" in the
-- admin.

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

-- Every sample dish must now exist as an active dish of its category.
do $$
begin
  if exists (
    select 1
    from sample_dishes s
    join public.categories c on c.key = s.category_key
    where not exists (
      select 1 from public.dishes d
      where d.category_id = c.id
        and d.is_active
        and public.normalize_name(d.name_i18n ->> 'tr') = public.normalize_name(s.name_tr)
    )
  ) then
    raise exception 'Some sample dishes are missing after the insert';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Packages and rules. option_count = options the customer's list offers per weekday (Monday-Friday) in the
-- category; one pick per category.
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
  (select string_agg(c.key || '=' || pr.option_count, ', ' order by c.sort)
     from public.package_rules pr join public.categories c on c.id = pr.category_id
    where pr.package_id = p.id) as rules,
  (select ls.address from public.landing_settings ls where ls.id) as landing_address,
  (select count(*) from public.landing_contacts c where lower(c.email) = 'dgtmbl@gmail.com') as order_contact_cards
from public.packages p
where public.normalize_name(p.name_i18n ->> 'tr') in (public.normalize_name('Standart Menü'), public.normalize_name('Ekonomik Menü'))
order by p.sort;
