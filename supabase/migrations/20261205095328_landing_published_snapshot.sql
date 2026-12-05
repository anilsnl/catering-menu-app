-- #29 The landing build sees only published content.
--
-- Before: `landing_content()` returned the live state of the tables. Changes saved after a publish
-- (drafts) silently went live with every deploy that rebuilt the landing (code change, tenant deploy).
-- Now: "Publish" (`mark_landing_published`, Edge Function only) writes a snapshot of the content to
-- `landing_settings.published_content`, and `landing_content()` returns only that snapshot, or empty
-- content if nothing was ever published.
--
-- Client firms (logos) are not part of the snapshot: firms are not landing content. When the published
-- `show_client_logos` is on, every build reads the currently active firms that have a logo (a firm that
-- leaves drops off with the next build).

alter table public.landing_settings add column published_content jsonb;

-- Draft (the current state of the tables). Not exposed to the API; copied only at publish time.
-- A featured item's image can live in different buckets: a custom image in `landing`, a library dish
-- in `dishes` (`image_bucket`). Inactive dishes are not published.
create function app.landing_draft_content()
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
        'opening_hours_i18n', ls.opening_hours_i18n,
        'show_client_logos', ls.show_client_logos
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
        'image_bucket', case
          when f.image_path is not null then 'landing'
          when d.image_path is not null then 'dishes'
        end,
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
    ), '[]')
  );
$$;
revoke execute on function app.landing_draft_content() from public, anon, authenticated;
grant execute on function app.landing_draft_content() to service_role;

-- On an installation that has published before, the first build after this migration must not empty
-- the site: the current content counts as published (best approximation; the next "Publish" settles it).
update public.landing_settings
   set published_content = app.landing_draft_content()
 where id and last_published_at is not null;

-- The only source the build reads (anon). Same shape as before, plus `settings.show_client_logos`,
-- `featured[].image_bucket` and `published_at`.
create or replace function public.landing_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with p as (
    select coalesce(ls.published_content, '{}'::jsonb) as c, ls.last_published_at
    from public.landing_settings ls where ls.id
  )
  select jsonb_build_object(
    'published_at', case when p.c = '{}'::jsonb then null else p.last_published_at end,
    'settings', coalesce(p.c -> 'settings', jsonb_build_object(
      'slogan_i18n', '{}'::jsonb, 'whatsapp_phone', null, 'whatsapp_message_i18n', '{}'::jsonb,
      'address', null, 'map_url', null, 'opening_hours_i18n', '{}'::jsonb, 'show_client_logos', false
    )),
    'slides', coalesce(p.c -> 'slides', '[]'::jsonb),
    'featured', coalesce(p.c -> 'featured', '[]'::jsonb),
    'contacts', coalesce(p.c -> 'contacts', '[]'::jsonb),
    -- Firm names/logos only with the published consent
    'clients', case
      when coalesce((p.c -> 'settings' ->> 'show_client_logos')::boolean, false) then coalesce((
        select jsonb_agg(jsonb_build_object('name', fi.name, 'logo_path', fi.logo_path) order by fi.name)
        from public.firms fi where fi.is_active and fi.logo_path is not null
      ), '[]')
      else '[]'::jsonb
    end
  )
  from p;
$$;

-- Publish: snapshot and time in a single update. Edge Function (service role) only.
create or replace function public.mark_landing_published()
returns timestamptz
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.landing_settings
     set published_content = app.landing_draft_content(),
         last_published_at = clock_timestamp()
   where id
  returning last_published_at;
$$;

-- Images of the published snapshot count as in use even after their rows are deleted (the site still
-- shows them).
create or replace function public.unused_images()
returns table (bucket_id text, image_key text, objects bigint, bytes bigint, last_created timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with published as (
    select coalesce(ls.published_content, '{}'::jsonb) as c from public.landing_settings ls where ls.id
  ),
  refs (bucket, k) as (
    select 'dishes', d.image_path from public.dishes d where d.image_path is not null
    union all select 'packages', p.cover_path from public.packages p where p.cover_path is not null
    union all select 'landing', s.image_path from public.landing_slides s
    union all select 'landing', f.image_path from public.landing_featured f where f.image_path is not null
    union all select 'firm-logos', fi.logo_path from public.firms fi where fi.logo_path is not null
    union all select 'landing', s ->> 'image_path'
      from published, jsonb_array_elements(coalesce(published.c -> 'slides', '[]')) s
    union all select f ->> 'image_bucket', f ->> 'image_path'
      from published, jsonb_array_elements(coalesce(published.c -> 'featured', '[]')) f
      where f ->> 'image_path' is not null
  ),
  objs as (
    select o.bucket_id as bucket,
           regexp_replace(o.name, '/[^/]*$', '') as k,
           coalesce((o.metadata ->> 'size')::bigint, 0) as size,
           o.created_at
    from storage.objects o
    where o.bucket_id = any (array['dishes', 'packages', 'landing', 'firm-logos'])
  )
  select o.bucket, o.k, count(*), sum(o.size), max(o.created_at)
  from objs o
  where not exists (select 1 from refs r where r.bucket = o.bucket and r.k = o.k)
  group by o.bucket, o.k
  order by o.bucket, o.k;
$$;
