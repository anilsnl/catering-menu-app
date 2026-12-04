-- #18 mutfak dökümü, #41 kutu etiketi: çıktı verisi.
-- Yalnızca catering admin. Firmalar teslim saatine göre sıralanır (teslim saati yoksa sona), firma içinde
-- soyad → ad Türk alfabesiyle (tr-x-icu). Dalga dalga basım için firma filtresi (p_firm_ids, null = hepsi).
-- Tasarım: canvas › "Admin · Günlük Seçimler · Çıktılar", "Baskı · Mutfak dökümü", "Baskı · A4 kutu etiketleri".

create function app.require_catering_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not coalesce((select app.is_catering_admin()), false) then
    raise exception 'Bu çıktı yalnızca catering yöneticisine açık' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function app.require_catering_admin() from public, anon;
grant execute on function app.require_catering_admin() to authenticated, service_role;

-- Firmalar: teslim sırası, kapanış durumu, kutu sayısı (o gün en az bir seçim yapan çalışan).
create function public.print_firms(p_day date)
returns table (
  delivery_order bigint, firm_id uuid, name text, slug text, delivery_time time,
  deadline timestamptz, is_closed boolean, boxes bigint, active_employees bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  select
    row_number() over (order by f.delivery_time nulls last, f.name collate "tr-x-icu", f.id),
    f.id, f.name, f.slug, f.delivery_time,
    public.selection_deadline(f.id, p_day),
    now() >= public.selection_deadline(f.id, p_day),
    (select count(distinct s.employee_id) from public.selections s where s.firm_id = f.id and s.day = p_day),
    (select count(*) from public.employees e where e.firm_id = f.id and e.is_active)
  from public.firms f
  where f.is_active
  order by 1;
end;
$$;

-- Kişi başına bir satır: paketleme listesi ve kutu etiketi. Seçim yapmayan çalışan listelenmez.
-- picks: {"<kategori anahtarı>": {"dish_id": ..., "name_i18n": {...}}}
create function public.print_selections(p_day date, p_firm_ids uuid[] default null)
returns table (
  delivery_order bigint, firm_id uuid, firm_name text, firm_seq bigint, firm_total bigint,
  employee_id uuid, last_name text, first_name text, picks jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  with fs as (
    select pf.delivery_order, pf.firm_id, pf.name
    from public.print_firms(p_day) pf
    where p_firm_ids is null or pf.firm_id = any (p_firm_ids)
  ),
  per_emp as (
    select s.employee_id, s.firm_id,
           jsonb_object_agg(c.key, jsonb_build_object('dish_id', d.id, 'name_i18n', d.name_i18n)) as picks
    from public.selections s
    join public.categories c on c.id = s.category_id
    join public.dishes d on d.id = s.dish_id
    where s.day = p_day
    group by s.employee_id, s.firm_id
  )
  select
    fs.delivery_order, fs.firm_id, fs.name,
    row_number() over (partition by fs.firm_id
                       order by e.last_name collate "tr-x-icu", e.first_name collate "tr-x-icu", e.id),
    count(*) over (partition by fs.firm_id),
    e.id, e.last_name, e.first_name, pe.picks
  from per_emp pe
  join fs on fs.firm_id = pe.firm_id
  join public.employees e on e.id = pe.employee_id
  order by fs.delivery_order, 4;
end;
$$;

-- Mutfak dökümü sayfa 1: yemek × firma porsiyon (istemci firma sütunlarına çevirir).
create function public.print_portions(p_day date, p_firm_ids uuid[] default null)
returns table (
  category_id smallint, category_key text, category_sort smallint, dish_id uuid,
  dish_name_i18n jsonb, allergens text[], firm_id uuid, portions bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform app.require_catering_admin();
  return query
  select c.id, c.key, c.sort, d.id, d.name_i18n, d.allergens, s.firm_id, count(*)
  from public.selections s
  join public.categories c on c.id = s.category_id
  join public.dishes d on d.id = s.dish_id
  join public.firms f on f.id = s.firm_id and f.is_active
  where s.day = p_day
    and (p_firm_ids is null or s.firm_id = any (p_firm_ids))
  group by c.id, c.key, c.sort, d.id, d.name_i18n, d.allergens, s.firm_id
  order by c.sort, d.id, s.firm_id;
end;
$$;

revoke execute on function
  public.print_firms(date),
  public.print_selections(date, uuid[]),
  public.print_portions(date, uuid[])
from public, anon;
grant execute on function
  public.print_firms(date),
  public.print_selections(date, uuid[]),
  public.print_portions(date, uuid[])
to authenticated, service_role;
