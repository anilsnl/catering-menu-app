-- #19 Ayarlar: değişiklik kaydı (kim, ne zaman, ne değişti) ve servis takvimi.

create table public.settings_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,                       -- auth.uid(); bakım/servis işlemlerinde boş
  table_name text not null,
  row_key text,
  action text not null check (action in ('insert', 'update', 'delete')),
  changes jsonb not null            -- {"kolon": {"old": ..., "new": ...}}, yalnızca değişen kolonlar
);
create index settings_audit_at_idx on public.settings_audit (at desc);

alter table public.settings_audit enable row level security;
-- Yalnızca okunur ve yalnızca catering admin'e; yazma yalnızca trigger'dan.
create policy read on public.settings_audit for select to authenticated
  using ((select app.is_catering_admin()));
revoke insert, update, delete, truncate on public.settings_audit from anon, authenticated;

-- Değişen kolonları kaydeder. Trigger argümanları verilirse yalnızca o kolonlar izlenir.
create function app.audit_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'updated_at' end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'updated_at' end;
  ch jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(coalesce(n, o)) loop
    if (tg_nargs = 0 or k = any (tg_argv)) and (o -> k) is distinct from (n -> k) then
      ch := ch || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
    end if;
  end loop;
  if ch <> '{}' then
    insert into public.settings_audit (actor, table_name, row_key, action, changes)
    values (auth.uid(), tg_table_name,
            coalesce(coalesce(n, o) ->> 'id', coalesce(n, o) ->> 'day'),
            lower(tg_op), ch);
  end if;
  return null;
end;
$$;
revoke execute on function app.audit_settings() from public, anon, authenticated;

create trigger tenant_settings_audit after update on public.tenant_settings
  for each row execute function app.audit_settings();
create trigger service_days_audit after insert or update or delete on public.service_days
  for each row execute function app.audit_settings();
-- Firmalarda yalnızca ayar niteliğindeki kolonlar (QR token değeri kayda girmez).
create trigger firms_audit after update on public.firms
  for each row execute function app.audit_settings(
    'name', 'slug', 'package_id', 'quota', 'cutoff_time', 'delivery_time', 'is_active');

-- Ayın takvimi: her gün için açık mı, kaynağı (varsayılan iş günü / gün bazında istisna) ve not.
-- is_service_day ile aynı kural.
create function public.service_calendar(p_month date)
returns table (day date, is_open boolean, source text, note text)
language sql
stable
security invoker
set search_path = ''
as $$
  with m as (select date_trunc('month', p_month)::date as first)
  select
    m.first + g.i,
    coalesce(sd.is_open, extract(isodow from m.first + g.i)::smallint = any (ts.default_workdays)),
    case when sd.day is null then 'default' else 'override' end,
    sd.note
  from m
  cross join generate_series(0, ((m.first + interval '1 month')::date - m.first) - 1) as g(i)
  cross join public.tenant_settings ts
  left join public.service_days sd on sd.day = m.first + g.i
  where ts.id
  order by 1;
$$;
revoke execute on function public.service_calendar(date) from public, anon;
grant execute on function public.service_calendar(date) to authenticated, service_role;
