-- #14 Haftalık menü planlama: kapanış kilidi, yayınlama ve önceki haftayı kopyalama.
--
-- Kilit kuralı: yayındaki bir haftada, bir günün menüsü o günün "menü kapanışı" geçince değişmez.
-- Firmaların kapanış saati farklı olabildiği için menü kapanışı, paketi kullanan aktif firmaların en
-- erken kapanışı ile tenant varsayılan kapanışının küçüğüdür (güvenli taraf: bir firma için seçim
-- kapanmışsa o günün menüsü artık herkes için sabittir). Taslak menü serbesttir; zaten çalışana görünmez.
-- Bakım için (ör. geçmiş kayıt düzeltme) yalnızca açıkça istenirse atlanır:
--   set local app.bypass_menu_lock = 'on';  -- sadece postgres/service_role oturumlarında

-- ---------------------------------------------------------------------------
-- Menü kapanışı
-- ---------------------------------------------------------------------------

-- RLS'ten bağımsız hesaplansın (tüm firmalar sayılır) diye security definer.
create function public.menu_edit_deadline(p_package_id uuid, p_day date)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select least(
    (p_day + ts.default_cutoff_time) at time zone ts.timezone,
    (
      select min(public.selection_deadline(f.id, p_day))
      from public.firms f
      where f.package_id = p_package_id and f.is_active
    )
  )
  from public.tenant_settings ts
  where ts.id;
$$;

-- Haftanın 7 günü için menü kapanışı (admin ekranı kilitli günleri göstermek için).
create function public.menu_day_deadlines(p_package_id uuid, p_week_start date)
returns table (day date, deadline timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select p_week_start + g.i, public.menu_edit_deadline(p_package_id, p_week_start + g.i)
  from generate_series(0, 6) as g(i)
  order by 1;
$$;

revoke execute on function
  public.menu_edit_deadline(uuid, date),
  public.menu_day_deadlines(uuid, date)
from public, anon;
grant execute on function
  public.menu_edit_deadline(uuid, date),
  public.menu_day_deadlines(uuid, date)
to authenticated, service_role;

-- Bakım atlatması: yalnızca postgres/service_role ve ayar açıkken. Trigger'lar security invoker
-- kalmalı; yoksa current_user her zaman sahip olurdu ve herkes atlayabilirdi.
create function app.menu_lock_bypassed()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_setting('app.bypass_menu_lock', true) = 'on'
    and current_user in ('postgres', 'service_role', 'supabase_admin');
$$;
revoke execute on function app.menu_lock_bypassed() from public;
grant execute on function app.menu_lock_bypassed() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- menu_items: yayındaki haftada kapanışı geçmiş gün değişmez
-- ---------------------------------------------------------------------------
create function public.enforce_menu_item_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_menu record;
  v_day date;
  v_menu_id uuid;
begin
  if app.menu_lock_bypassed() then
    return coalesce(new, old);
  end if;

  -- Güncellemede hem eski hem yeni gün kontrol edilir (kilitli günden ya da kilitli güne taşıma).
  -- PG 11+: INSERT'te OLD, DELETE'te NEW null'dır.
  for v_menu_id, v_day in
    select x.menu_id, x.day
    from (values
      (case when tg_op <> 'INSERT' then old.weekly_menu_id end, case when tg_op <> 'INSERT' then old.day end),
      (case when tg_op <> 'DELETE' then new.weekly_menu_id end, case when tg_op <> 'DELETE' then new.day end)
    ) as x(menu_id, day)
    where x.menu_id is not null
  loop
    -- Hafta satırı yoksa (ör. hafta silinirken cascade) kontrol edilecek yayın da yoktur.
    select wm.status, wm.package_id into v_menu from public.weekly_menus wm where wm.id = v_menu_id;
    if v_menu.status = 'published' and now() >= public.menu_edit_deadline(v_menu.package_id, v_day) then
      raise exception 'Bu günün kapanış saati geçti; yayındaki menü değiştirilemez'
        using errcode = 'P0001', hint = 'menu_locked';
    end if;
  end loop;

  return coalesce(new, old);
end;
$$;

create trigger menu_items_lock
  before insert or update or delete on public.menu_items
  for each row execute function public.enforce_menu_item_lock();

-- ---------------------------------------------------------------------------
-- weekly_menus: yayın zamanı sunucuda; kilitli günü olan yayındaki hafta geri alınamaz
-- ---------------------------------------------------------------------------
create function public.enforce_weekly_menu_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'DELETE' then
    if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
      new.published_at := now();
    elsif new.status = 'draft' then
      new.published_at := null;
    end if;
  end if;

  -- Paket silinirken gelen cascade kilide takılmaz: paket ancak hiçbir firma ona bağlı değilken
  -- silinebilir (firms.package_id on delete restrict), yani menüyü gören çalışan yoktur. Cascade
  -- anında paket satırı artık görünmez. Seçimler menüye değil firma/gün/yemeğe bağlı (#13).
  if tg_op = 'DELETE' and not exists (select 1 from public.packages where id = old.package_id) then
    return old;
  end if;

  if tg_op <> 'INSERT'
     and old.status = 'published'
     and not app.menu_lock_bypassed()
     and (
       tg_op = 'DELETE'
       or new.status <> 'published'
       or new.package_id <> old.package_id
       or new.week_start <> old.week_start
     )
     and exists (
       select 1 from generate_series(0, 6) as g(i)
       where now() >= public.menu_edit_deadline(old.package_id, old.week_start + g.i)
     ) then
    raise exception 'Kapanışı geçmiş günü olan yayındaki menü geri alınamaz'
      using errcode = 'P0001', hint = 'menu_locked';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger weekly_menus_lock
  before insert or update or delete on public.weekly_menus
  for each row execute function public.enforce_weekly_menu_lock();

revoke execute on function public.enforce_menu_item_lock(), public.enforce_weekly_menu_lock()
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Önceki haftayı kopyala (tek işlem)
-- ---------------------------------------------------------------------------
-- Hedef hafta taslak ve boş olmalı (yoksa taslak olarak oluşur). Pasif yemekler ve hedef haftada kapalı
-- günler atlanır. Kategori yemeğin güncel kategorisinden alınır (sonradan değişmişse kopya bozulmasın).
-- Dönüş: {weekly_menu_id, copied, skipped_inactive, skipped_closed}
-- Hatalar (hint): invalid, source_empty, menu_published, week_not_empty; yetki yoksa 42501.
create function public.copy_week(p_package_id uuid, p_from_week date, p_to_week date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_from uuid;
  v_to public.weekly_menus;
  v_offset integer := p_to_week - p_from_week;
  v_copied integer;
  v_inactive integer;
  v_closed integer;
begin
  if not app.is_catering_admin() then
    raise exception 'Menüyü yalnızca catering yöneticisi kopyalayabilir' using errcode = '42501';
  end if;
  if p_package_id is null or p_from_week is null or p_to_week is null
     or extract(isodow from p_from_week) <> 1 or extract(isodow from p_to_week) <> 1
     or p_from_week = p_to_week then
    raise exception 'Hafta başlangıcı pazartesi olmalı ve haftalar farklı olmalı'
      using errcode = 'P0001', hint = 'invalid';
  end if;

  select wm.id into v_from
  from public.weekly_menus wm
  where wm.package_id = p_package_id and wm.week_start = p_from_week;
  if v_from is null or not exists (select 1 from public.menu_items where weekly_menu_id = v_from) then
    raise exception 'Kopyalanacak menü yok' using errcode = 'P0001', hint = 'source_empty';
  end if;

  insert into public.weekly_menus (package_id, week_start)
  values (p_package_id, p_to_week)
  on conflict (package_id, week_start) do nothing;
  -- Eşzamanlı iki kopyalama aynı haftayı iki kez doldurmasın.
  select * into v_to
  from public.weekly_menus
  where package_id = p_package_id and week_start = p_to_week
  for update;

  if v_to.status <> 'draft' then
    raise exception 'Hedef hafta yayında' using errcode = 'P0001', hint = 'menu_published';
  end if;
  if exists (select 1 from public.menu_items where weekly_menu_id = v_to.id) then
    raise exception 'Hedef hafta boş değil' using errcode = 'P0001', hint = 'week_not_empty';
  end if;

  select
    count(*) filter (where not d.is_active),
    count(*) filter (where d.is_active and not public.is_service_day(mi.day + v_offset))
  into v_inactive, v_closed
  from public.menu_items mi
  join public.dishes d on d.id = mi.dish_id
  where mi.weekly_menu_id = v_from;

  insert into public.menu_items (weekly_menu_id, day, category_id, dish_id, sort)
  select v_to.id, mi.day + v_offset, d.category_id, mi.dish_id, mi.sort
  from public.menu_items mi
  join public.dishes d on d.id = mi.dish_id and d.is_active
  where mi.weekly_menu_id = v_from
    and public.is_service_day(mi.day + v_offset);
  get diagnostics v_copied = row_count;

  return jsonb_build_object(
    'weekly_menu_id', v_to.id,
    'copied', v_copied,
    'skipped_inactive', v_inactive,
    'skipped_closed', v_closed
  );
end;
$$;

revoke execute on function public.copy_week(uuid, date, date) from public, anon;
grant execute on function public.copy_week(uuid, date, date) to authenticated, service_role;
