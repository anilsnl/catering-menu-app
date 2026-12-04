-- #80 Pasife alınan yemek: ileri tarihli menüler için önizleme ve yöneticinin seçimi
-- (karar, open-questions 24). Bugün ve sonrası; kilitli güne (#14) ve geçmişe dokunulmaz.

-- Yemeğin bugün ve sonrasındaki menü günleri, kilit durumu ve o gün bu yemeği seçmiş çalışan sayısı.
-- Seçim sayısı, o menünün paketini kullanan firmaların seçimleridir.
create function public.dish_future_usage(p_dish_id uuid)
returns table (
  day date,
  package_id uuid,
  package_name_i18n jsonb,
  published boolean,
  locked boolean,
  selections bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone (select timezone from public.tenant_settings where id))::date;
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  return query
  select mi.day, wm.package_id, p.name_i18n,
         wm.status = 'published',
         wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day),
         (select count(*) from public.selections s
          join public.firms f on f.id = s.firm_id
          where s.dish_id = p_dish_id and s.day = mi.day and f.package_id = wm.package_id)
  from public.menu_items mi
  join public.weekly_menus wm on wm.id = mi.weekly_menu_id
  join public.packages p on p.id = wm.package_id
  where mi.dish_id = p_dish_id and mi.day >= v_today
  order by mi.day, p.id;
end;
$$;

-- Yemeği pasife alır. p_remove_from_menus:
--   false → yalnızca pasife alır, menüler olduğu gibi kalır ("menülerde bırak")
--   true  → kilidi geçmemiş ileri tarihli günlerden menü satırlarını ve o günlerde bu yemeği seçmiş
--           çalışanların seçimlerini de siler; çalışan o gün için yeniden seçer.
-- Tek işlem. Dönüş: {removed_items, removed_selections, kept_locked}. Hata: 42501, hint not_found.
create function public.deactivate_dish(p_dish_id uuid, p_remove_from_menus boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone (select timezone from public.tenant_settings where id))::date;
  v_items integer := 0;
  v_selections integer := 0;
  v_locked integer := 0;
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  update public.dishes set is_active = false where id = p_dish_id;
  if not found then
    raise exception 'Yemek yok' using errcode = 'P0001', hint = 'not_found';
  end if;

  if p_remove_from_menus then
    with t as (
      select mi.id, mi.day, wm.package_id,
             wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day) as locked
      from public.menu_items mi
      join public.weekly_menus wm on wm.id = mi.weekly_menu_id
      where mi.dish_id = p_dish_id and mi.day >= v_today
    ),
    del_selections as (
      delete from public.selections s
      using public.firms f, t
      where s.dish_id = p_dish_id and f.id = s.firm_id
        and s.day = t.day and f.package_id = t.package_id and not t.locked
      returning 1
    ),
    del_items as (
      delete from public.menu_items mi using t where mi.id = t.id and not t.locked
      returning 1
    )
    select (select count(*) from del_items), (select count(*) from del_selections),
           (select count(*) from t where t.locked)
    into v_items, v_selections, v_locked;
  else
    select count(*) into v_locked
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where mi.dish_id = p_dish_id and mi.day >= v_today
      and wm.status = 'published' and now() >= public.menu_edit_deadline(wm.package_id, mi.day);
  end if;

  return jsonb_build_object(
    'removed_items', v_items, 'removed_selections', v_selections, 'kept_locked', v_locked
  );
end;
$$;

revoke execute on function
  public.dish_future_usage(uuid),
  public.deactivate_dish(uuid, boolean)
from public, anon;
grant execute on function
  public.dish_future_usage(uuid),
  public.deactivate_dish(uuid, boolean)
to authenticated, service_role;
