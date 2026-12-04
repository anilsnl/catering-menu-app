-- Yerel geliştirme verisi (`npx supabase db reset`). Canlı projeye uygulanmaz.
-- Tarihler çalıştırıldığı haftaya göre hesaplanır: bu hafta ve gelecek hafta yayında menü.

insert into public.packages (id, name_i18n, description_i18n, sort) values
  ('11111111-0000-0000-0000-000000000001', '{"tr":"Standart","en":"Standard"}', '{"tr":"Günlük klasik ev yemekleri"}', 1),
  ('11111111-0000-0000-0000-000000000002', '{"tr":"Premium","en":"Premium"}', '{"tr":"Balık ve şef tabakları"}', 2),
  ('11111111-0000-0000-0000-000000000003', '{"tr":"Diyet","en":"Diet"}', '{"tr":"Düşük kalorili, sebze ağırlıklı"}', 3);

insert into public.package_rules (package_id, category_id, option_count)
select p.id, c.id, case c.key when 'main' then 3 else 2 end
from public.packages p cross join public.categories c;

insert into public.dishes (id, category_id, name_i18n, tags, allergens)
select v.id::uuid, c.id, v.name::jsonb, v.tags::text[], v.allergens::text[]
from (values
  ('22222222-0000-0000-0000-000000000001', 'soup', '{"tr":"Mercimek çorbası","en":"Red lentil soup"}', '{vegetarian}', '{}'),
  ('22222222-0000-0000-0000-000000000002', 'soup', '{"tr":"Tarhana çorbası"}', '{vegetarian}', '{gluten,milk}'),
  ('22222222-0000-0000-0000-000000000003', 'soup', '{"tr":"Sebze çorbası"}', '{vegan}', '{}'),
  ('22222222-0000-0000-0000-000000000011', 'main', '{"tr":"Hünkâr beğendi"}', '{}', '{milk,gluten}'),
  ('22222222-0000-0000-0000-000000000012', 'main', '{"tr":"Fırında levrek","en":"Oven-baked sea bass"}', '{}', '{fish}'),
  ('22222222-0000-0000-0000-000000000013', 'main', '{"tr":"Nohut yemeği"}', '{vegetarian}', '{}'),
  ('22222222-0000-0000-0000-000000000014', 'main', '{"tr":"İzmir köfte"}', '{}', '{gluten}'),
  ('22222222-0000-0000-0000-000000000021', 'side', '{"tr":"Pirinç pilavı"}', '{vegetarian}', '{}'),
  ('22222222-0000-0000-0000-000000000022', 'side', '{"tr":"Mevsim salata"}', '{vegan}', '{}'),
  ('22222222-0000-0000-0000-000000000031', 'dessert', '{"tr":"Kazandibi"}', '{vegetarian}', '{milk}'),
  ('22222222-0000-0000-0000-000000000032', 'dessert', '{"tr":"Mevsim meyvesi"}', '{vegan}', '{}')
) as v(id, cat, name, tags, allergens)
join public.categories c on c.key = v.cat;

insert into public.firms (id, name, slug, package_id, quota, cutoff_time) values
  ('33333333-0000-0000-0000-000000000001', 'Aksoy Lojistik', 'aksoy-lojistik', '11111111-0000-0000-0000-000000000001', 200, null),
  ('33333333-0000-0000-0000-000000000002', 'Nova Yazılım', 'nova-yazilim', '11111111-0000-0000-0000-000000000002', 70, '11:00');

insert into public.employees (firm_id, first_name, last_name, phone_last4) values
  ('33333333-0000-0000-0000-000000000001', 'Ayşe', 'Yılmaz', '4521'),
  ('33333333-0000-0000-0000-000000000001', 'Mehmet', 'Kaya', '0873'),
  ('33333333-0000-0000-0000-000000000001', 'Elif', 'Demir', '3390'),
  ('33333333-0000-0000-0000-000000000001', 'Burak', 'Şahin', '6612'),
  ('33333333-0000-0000-0000-000000000001', 'Selin', 'Kaya', '0873'), -- bilerek çakışma: admin uyarısını görmek için
  ('33333333-0000-0000-0000-000000000002', 'Kerem', 'Tan', '1204'),
  ('33333333-0000-0000-0000-000000000002', 'Zeynep', 'Çelik', '7745'),
  ('33333333-0000-0000-0000-000000000002', 'Can', 'Yıldız', '5180');

-- Bu hafta ve gelecek hafta, her paket için yayında menü (Pzt–Cum).
-- Bu haftanın geçmiş günleri kilitli (#14); örnek veri bakım ayarıyla yazılır.
set app.bypass_menu_lock = 'on';
with weeks as (
  select date_trunc('week', now() at time zone 'Europe/Istanbul')::date + w * 7 as week_start
  from generate_series(0, 1) w
),
menus as (
  insert into public.weekly_menus (package_id, week_start, status, published_at)
  select p.id, wk.week_start, 'published', now()
  from public.packages p cross join weeks wk
  returning id, week_start
)
insert into public.menu_items (weekly_menu_id, day, category_id, dish_id, sort)
select m.id, m.week_start + d, dsh.category_id, dsh.id, row_number() over (partition by m.id, d, dsh.category_id order by dsh.id)
from menus m
cross join generate_series(0, 4) d
join public.dishes dsh on true
join public.categories c on c.id = dsh.category_id
where (c.key = 'main' and (abs(hashtext(dsh.id::text || d)) % 4) < 3)
   or (c.key <> 'main' and (abs(hashtext(dsh.id::text || d)) % 3) < 2);
reset app.bypass_menu_lock;
