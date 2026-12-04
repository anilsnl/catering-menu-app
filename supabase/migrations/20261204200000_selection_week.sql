-- #21 Seçim penceresi: çalışan yalnızca içinde bulunulan haftanın (tenant saat dilimi) günlerini seçer.
-- Müşteri kararı (knowledge/raw/2026-12-04-secim-haftasi.md): haftalık menü yayınlandıysa haftanın
-- kalan günleri önceden seçilebilir; her gün kendi kapanış saatine kadar değişir. Sonraki haftalar
-- yalnızca önizlemedir. Sıra: aktiflik → servis günü → kapanış → hafta → menüde olma.

create or replace function public.validate_selection()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_firm_id uuid;
  v_package_id uuid;
  v_active boolean;
  v_today date;
begin
  select e.firm_id, f.package_id, (e.is_active and f.is_active)
    into v_firm_id, v_package_id, v_active
  from public.employees e
  join public.firms f on f.id = e.firm_id
  where e.id = new.employee_id;

  new.firm_id := v_firm_id;

  if current_setting('app.bypass_selection_rules', true) = 'on'
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if not v_active then
    raise exception 'Çalışan ya da firma aktif değil' using errcode = 'P0001', hint = 'inactive';
  end if;
  if not public.is_service_day(new.day) then
    raise exception 'Bu gün servis günü değil' using errcode = 'P0001', hint = 'closed_day';
  end if;
  if now() >= public.selection_deadline(v_firm_id, new.day) then
    raise exception 'Seçim saati kapandı' using errcode = 'P0001', hint = 'cutoff_passed';
  end if;
  v_today := (now() at time zone (select timezone from public.tenant_settings where id))::date;
  if date_trunc('week', new.day) <> date_trunc('week', v_today) then
    raise exception 'Bu haftanın seçimi henüz açılmadı' using errcode = 'P0001', hint = 'not_open_yet';
  end if;
  if not exists (
    select 1
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = v_package_id
      and wm.status = 'published'
      and mi.day = new.day
      and mi.category_id = new.category_id
      and mi.dish_id = new.dish_id
  ) then
    raise exception 'Yemek bu günün menüsünde yok' using errcode = 'P0001', hint = 'not_on_menu';
  end if;
  return new;
end;
$$;
