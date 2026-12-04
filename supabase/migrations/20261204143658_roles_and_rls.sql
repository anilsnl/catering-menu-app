-- #6 Roller ve RLS. Roller: catering_admin (her şey), firm_admin (kendi firması: çalışanlar ve seçim sayıları).
-- Çalışanlar Auth kullanıcısı değildir; onların erişimi #7'deki security definer RPC'lerden geçer.
-- Ayrıntı: knowledge/wiki/roles.md, docs/adr/0002-calisan-verisi-ve-giris.md.

-- Yardımcılar, API'ye açık olmayan bir şemada (PostgREST yalnızca public'i sunar).
create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

create function app.is_catering_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and role = 'catering_admin'
  );
$$;

-- Oturumdaki firma yetkilisinin firmaları.
create function app.firm_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(fa.firm_id), '{}')
  from public.firm_admins fa
  join public.profiles p on p.user_id = fa.user_id and p.role = 'firm_admin'
  where fa.user_id = auth.uid();
$$;

revoke execute on function app.is_catering_admin(), app.firm_ids() from public;
grant execute on function app.is_catering_admin(), app.firm_ids() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Politikalar: işlem başına tek politika (permissive politikalar üst üste binmesin)
-- ---------------------------------------------------------------------------

-- Yalnızca catering admin'in yönettiği tablolar.
do $$
declare
  t text;
begin
  foreach t in array array[
    'dishes', 'packages', 'package_rules', 'weekly_menus', 'menu_items',
    'landing_settings', 'landing_slides', 'landing_featured', 'landing_contacts'
  ] loop
    execute format(
      'create policy catering_admin_all on public.%I for all to authenticated
         using ((select app.is_catering_admin())) with check ((select app.is_catering_admin()))',
      t
    );
  end loop;
end;
$$;

-- Okuması herkese (giriş yapmış), yazması admin'e açık tablolar ve satır filtreleri.
-- Satır: tablo, okuma koşulu.
do $$
declare
  r record;
  admin constant text := '(select app.is_catering_admin())';
begin
  for r in
    select * from (values
      ('tenant_settings', 'true'),
      ('service_days',    'true'),
      ('categories',      'true'),
      ('profiles',        'user_id = (select auth.uid()) or ' || admin),
      ('firm_admins',     'user_id = (select auth.uid()) or ' || admin),
      ('firms',           'id = any ((select app.firm_ids())::uuid[]) or ' || admin),
      ('selections',      'firm_id = any ((select app.firm_ids())::uuid[]) or ' || admin)
    ) v(tbl, read_using)
  loop
    execute format('create policy read on public.%I for select to authenticated using (%s)', r.tbl, r.read_using);
    execute format('create policy admin_insert on public.%I for insert to authenticated with check (%s)', r.tbl, admin);
    execute format('create policy admin_update on public.%I for update to authenticated using (%s) with check (%s)', r.tbl, admin, admin);
    execute format('create policy admin_delete on public.%I for delete to authenticated using (%s)', r.tbl, admin);
  end loop;
end;
$$;

-- Çalışanlar: firma yetkilisi kendi firmasında ekler, okur, günceller (çıkarma = pasife alma).
-- Başka firmaya taşıma with check ile engellenir; silme yalnızca admin.
create policy read on public.employees for select to authenticated
  using (firm_id = any ((select app.firm_ids())::uuid[]) or (select app.is_catering_admin()));
create policy write_insert on public.employees for insert to authenticated
  with check (firm_id = any ((select app.firm_ids())::uuid[]) or (select app.is_catering_admin()));
create policy write_update on public.employees for update to authenticated
  using (firm_id = any ((select app.firm_ids())::uuid[]) or (select app.is_catering_admin()))
  with check (firm_id = any ((select app.firm_ids())::uuid[]) or (select app.is_catering_admin()));
create policy admin_delete on public.employees for delete to authenticated
  using ((select app.is_catering_admin()));

-- ---------------------------------------------------------------------------
-- Landing: build sırasında anonim okunan, yalnızca yayınlanacak içerik
-- ---------------------------------------------------------------------------

create function public.landing_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'settings', (
      select jsonb_build_object(
        'slogan_i18n', ls.slogan_i18n,
        'whatsapp_phone', ls.whatsapp_phone,
        'whatsapp_message_i18n', ls.whatsapp_message_i18n,
        'address', ls.address,
        'map_url', ls.map_url,
        'opening_hours_i18n', ls.opening_hours_i18n
      )
      from public.landing_settings ls where ls.id
    ),
    'slides', coalesce((
      select jsonb_agg(jsonb_build_object(
        'image_path', s.image_path, 'title_i18n', s.title_i18n, 'subtitle_i18n', s.subtitle_i18n
      ) order by s.sort, s.id)
      from public.landing_slides s
    ), '[]'),
    'featured', coalesce((
      select jsonb_agg(jsonb_build_object(
        'image_path', coalesce(f.image_path, d.image_path),
        'title_i18n', case when f.title_i18n = '{}' then coalesce(d.name_i18n, '{}') else f.title_i18n end,
        'subtitle_i18n', f.subtitle_i18n,
        'tags', coalesce(d.tags, '{}')
      ) order by f.sort, f.id)
      from public.landing_featured f
      left join public.dishes d on d.id = f.dish_id and d.is_active
      where f.dish_id is null or d.id is not null
    ), '[]'),
    'contacts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'full_name', c.full_name, 'title_i18n', c.title_i18n, 'phone', c.phone,
        'email', c.email, 'show_whatsapp', c.show_whatsapp
      ) order by c.sort, c.id)
      from public.landing_contacts c
    ), '[]'),
    -- Firma adları/logoları yalnızca admin açıkça izin verirse yayınlanır.
    'clients', case
      when (select show_client_logos from public.landing_settings where id) then coalesce((
        select jsonb_agg(jsonb_build_object('name', fi.name, 'logo_path', fi.logo_path) order by fi.name)
        from public.firms fi where fi.is_active and fi.logo_path is not null
      ), '[]')
      else '[]'::jsonb
    end
  );
$$;

revoke execute on function public.landing_content() from public;
grant execute on function public.landing_content() to anon, authenticated, service_role;
