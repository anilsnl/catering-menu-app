-- #100 Geçmiş gün kilidi (karar: open-questions 31).
--
-- Servis takviminde geçmiş bir günün açık/kapalı durumu sunucuda değişmez: geçmiş gün için
-- service_days satırı eklenemez, açık/kapalı değeri değiştirilemez, silinemez, başka güne taşınamaz.
-- Not alanı serbesttir. "Geçmiş": tenant saat dilimine göre bugünden önceki gün; bugün ve sonrası serbest.
--
-- Varsayılan iş günleri değişince service_days satırı olmayan geçmiş günler yeni kurala göre açık ya da
-- kapalı sayılırdı (is_service_day), yani geçmiş mutabakat değişirdi. Bunu önlemek için değişiklik anında
-- durumu değişecek geçmiş günler eski kurala göre service_days satırı olarak sabitlenir. Aralık: ilk menü
-- haftası ya da ilk seçimin (hangisi önceyse) ayının başından düne kadar; mutabakat ay bazında olduğu için
-- kullanılan ilk ay da bütünüyle sabitlenir. Seçim saklama süresiyle sınırlıdır (daha eski seçimler zaten
-- silinir); sistem kullanılmadan önceki ayların mutabakatı yoktur.
--
-- Bakım için (ör. yanlış girilmiş geçmiş gün düzeltme) yalnızca açıkça istenirse atlanır:
--   set local app.bypass_past_day = 'on';  -- sadece postgres/service_role oturumlarında

create function app.past_day_bypassed()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_setting('app.bypass_past_day', true) = 'on'
    and current_user in ('postgres', 'service_role', 'supabase_admin');
$$;
revoke execute on function app.past_day_bypassed() from public;
grant execute on function app.past_day_bypassed() to anon, authenticated, service_role;

-- Trigger security invoker kalmalı; yoksa current_user her zaman sahip olurdu ve herkes atlayabilirdi.
create function public.enforce_past_day_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today date;
begin
  if app.past_day_bypassed() then
    return coalesce(new, old);
  end if;

  -- Yalnızca not değişiyorsa geçmiş gün de güncellenebilir.
  if tg_op = 'UPDATE' and new.day = old.day and new.is_open = old.is_open then
    return new;
  end if;

  v_today := (now() at time zone (select timezone from public.tenant_settings where id))::date;
  if v_today is null then
    -- Saat dilimi okunamazsa kilit açık kalmasın.
    raise exception 'Tenant ayarı okunamadı' using errcode = 'P0001';
  end if;

  -- PG 11+: INSERT'te OLD, DELETE'te NEW null'dır.
  if (tg_op <> 'INSERT' and old.day < v_today) or (tg_op <> 'DELETE' and new.day < v_today) then
    raise exception 'Geçmiş günün servis durumu değiştirilemez'
      using errcode = 'P0001', hint = 'past_day';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger service_days_past_lock
  before insert or update or delete on public.service_days
  for each row execute function public.enforce_past_day_lock();

-- Varsayılan iş günleri değişince geçmiş günleri eski kurala sabitle. Değişikliği yapan admin'in
-- oturumunda çalışır (settings_audit kaydında kişi olarak o görünür); service_days'e yazabilmek için
-- security definer ve yalnızca bu ekleme süresince atlatma açık.
create function app.freeze_past_service_days()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone new.timezone)::date;
  v_first date;
  v_from date;
  v_prev text;
begin
  v_first := least(
    (select min(week_start) from public.weekly_menus),
    (select min(day) from public.selections)
  );
  if v_first is null then
    return null;
  end if;
  v_from := greatest(
    date_trunc('month', v_first)::date,
    (v_today - make_interval(months => new.selection_retention_months))::date
  );
  if v_from >= v_today then
    return null;
  end if;

  v_prev := current_setting('app.bypass_past_day', true);
  perform set_config('app.bypass_past_day', 'on', true);

  insert into public.service_days (day, is_open)
  select g.d, extract(isodow from g.d)::smallint = any (old.default_workdays)
  from generate_series(v_from, v_today - 1, interval '1 day') as s(t)
  cross join lateral (select s.t::date as d) as g
  where (extract(isodow from g.d)::smallint = any (old.default_workdays))
     <> (extract(isodow from g.d)::smallint = any (new.default_workdays))
  on conflict (day) do nothing;

  perform set_config('app.bypass_past_day', coalesce(v_prev, ''), true);
  return null;
end;
$$;
revoke execute on function app.freeze_past_service_days() from public, anon, authenticated;

create trigger tenant_settings_freeze_past_days
  after update of default_workdays on public.tenant_settings
  for each row
  when (old.default_workdays is distinct from new.default_workdays)
  execute function app.freeze_past_service_days();
