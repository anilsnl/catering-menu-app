-- #12 Yemek kütüphanesi: kartlardaki "son menü" bilgisi ve pasif yemeğin menüye eklenememesi.
-- Pasife alma silme değildir: geçmiş menü satırları (menu_items) ve seçimler olduğu gibi kalır.

-- ---------------------------------------------------------------------------
-- Son menü: her yemeğin menüde olduğu en son gün
-- security_invoker: menu_items'ın RLS'i geçerli; yalnızca catering admin satır görür.
-- ---------------------------------------------------------------------------
create view public.dish_last_used
with (security_invoker = true) as
select dish_id, max(day) as last_day
from public.menu_items
group by dish_id;

revoke all on public.dish_last_used from public, anon, authenticated;
grant select on public.dish_last_used to authenticated, service_role;

-- Yemek başına en son gün için (dish_id, day); yabancı anahtar indeksinin yerini de tutar.
create index menu_items_dish_day_idx on public.menu_items (dish_id, day);
drop index public.menu_items_dish_idx;

-- ---------------------------------------------------------------------------
-- Pasif yemek menüye eklenemez (planlama #14). Var olan satırlar etkilenmez: yalnızca ekleme ve
-- yemeği değiştiren güncelleme denetlenir.
-- ---------------------------------------------------------------------------
create function public.ensure_menu_dish_active()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.dish_id = old.dish_id then
    return new;
  end if;
  if exists (select 1 from public.dishes where id = new.dish_id and not is_active) then
    raise exception 'Pasif yemek menüye eklenemez'
      using errcode = 'P0001', hint = 'dish_inactive';
  end if;
  return new;
end;
$$;

create trigger menu_items_active_dish
  before insert or update of dish_id on public.menu_items
  for each row execute function public.ensure_menu_dish_active();

revoke execute on function public.ensure_menu_dish_active() from public, anon, authenticated;
