-- Supabase advisor bulguları (#5).

-- Yabancı anahtar indeksleri: silme/güncelleme ve rapor sorguları için.
create index selections_firm_day_idx on public.selections (firm_id, day);
create index selections_dish_idx on public.selections (dish_id);
create index menu_items_dish_idx on public.menu_items (dish_id);
create index landing_featured_dish_idx on public.landing_featured (dish_id) where dish_id is not null;

-- Supabase'in "yeni tablolarda RLS'i otomatik aç" event trigger fonksiyonu (proje oluşturulurken
-- seçilirse gelir). RPC'den çağrılabilir görünmesin; event trigger olarak çalışmaya devam eder.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
