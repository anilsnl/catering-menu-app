-- #19 kabul kriterleri, sunucu tarafı: ayar değişikliği kural fonksiyonlarına anında yansır.
-- Menü uygulamasının geri sayımı `employee_week › deadline`'dan, seçim kontrolü `validate_selection`'dan
-- gelir; ikisi de `selection_deadline` ve `is_service_day`'i her çağrıda okur (önbellek yok).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, cutoff_time) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 10, null),
  ('00000000-0000-0000-0000-00000000f002', 'Deniz Tekstil', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 10, '09:45');
update public.tenant_settings
set default_workdays = '{1,2,3,4,5}', default_cutoff_time = '10:30', timezone = 'Europe/Istanbul'
where id;

-- Kapanış saati: firmada boşsa tenant varsayılanı, değişince yeni değer
select is(public.selection_deadline('00000000-0000-0000-0000-00000000f001', '2094-05-03'),
  '2094-05-03 10:30:00+03'::timestamptz, 'firma kapanışı boş: varsayılan 10:30');
update public.tenant_settings set default_cutoff_time = '11:15' where id;
select is(public.selection_deadline('00000000-0000-0000-0000-00000000f001', '2094-05-03'),
  '2094-05-03 11:15:00+03'::timestamptz, 'varsayılan değişince kapanış yeni saati kullanır');
select is(public.selection_deadline('00000000-0000-0000-0000-00000000f002', '2094-05-03'),
  '2094-05-03 09:45:00+03'::timestamptz, 'kendi kapanış saati olan firma etkilenmez');

-- Servis takvimi: kapatılan iş günü kapalı, açılan hafta sonu açık; varsayılan günler değişince de
insert into public.service_days (day, is_open, note) values
  ('2094-05-19', false, 'Bayram'), ('2094-05-01', true, 'Telafi');
select ok(not public.is_service_day('2094-05-19'), 'takvimde kapatılan Çarşamba kapalı');
select ok(public.is_service_day('2094-05-01'), 'takvimde açılan Cumartesi açık');
select ok(not public.is_service_day('2094-05-08'), 'açılmamış Cumartesi kapalı');
update public.tenant_settings set default_workdays = '{1,2,3,4,5,6}' where id;
select ok(public.is_service_day('2094-05-08'), 'Cumartesi varsayılan iş günü olunca açık');

select * from finish();
rollback;
