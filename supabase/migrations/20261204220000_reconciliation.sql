-- #26 Günlük mutabakat: rapor satırına aktif çalışan, seçmeyen sayısı ve kapanış anı eklenir;
-- yetki açıkça kontrol edilir (catering admin her firma, firma yetkilisi yalnızca kendi firması).
-- Dönüş tipi değiştiği için fonksiyon yeniden oluşturulur.
-- Not: aktif çalışan sayısı bugünkü durumdur; geçmiş günler için ayrı tarihçe tutulmuyor.

drop function public.monthly_reconciliation(uuid, date);

create function public.monthly_reconciliation(p_firm_id uuid, p_month date)
returns table (
  day date, selected_employees bigint, is_closed boolean,
  active_employees bigint, not_selected bigint, deadline timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_active bigint;
begin
  if not (coalesce((select app.is_catering_admin()), false) or p_firm_id = any (app.firm_ids())) then
    raise exception 'Bu firmanın mutabakatını görme yetkin yok' using errcode = '42501';
  end if;

  select count(*) into v_active from public.employees e where e.firm_id = p_firm_id and e.is_active;

  return query
  with m as (select date_trunc('month', p_month)::date as first),
  days as (
    select m.first + g.i as d
    from m cross join generate_series(0, ((m.first + interval '1 month')::date - m.first) - 1) as g(i)
  ),
  sel as (
    select s.day, count(distinct s.employee_id) as n
    from public.selections s, m
    where s.firm_id = p_firm_id and s.day >= m.first and s.day < (m.first + interval '1 month')::date
    group by s.day
  )
  select
    days.d,
    coalesce(sel.n, 0),
    now() >= public.selection_deadline(p_firm_id, days.d),
    v_active,
    greatest(v_active - coalesce(sel.n, 0), 0),
    public.selection_deadline(p_firm_id, days.d)
  from days
  left join sel on sel.day = days.d
  where public.is_service_day(days.d)
  order by 1;
end;
$$;

revoke execute on function public.monthly_reconciliation(uuid, date) from public, anon;
grant execute on function public.monthly_reconciliation(uuid, date) to authenticated, service_role;
