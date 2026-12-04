-- #8 Görsel depolama. Ayrıntı: docs/architecture.md › Görseller.
--
-- Görsel anahtarı bir klasördür; aynı görselin boyutları onun altındadır:
--   dishes/<hash>/400.webp, dishes/<hash>/800.webp, dishes/<hash>/1200.webp
--   firm-logos/<firm_id>/<hash>/400.webp
-- Tablolardaki *_path kolonları bu anahtarı tutar (dishes.image_path = '<hash>').
-- Hash içerikten üretilir; dosya değişmez, bu yüzden Cache-Control: immutable güvenlidir.

-- ---------------------------------------------------------------------------
-- Bucket'lar: herkese açık okuma (Smart CDN, URL tahmin edilemez hash'tir), boyut ve tür sınırı
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('dishes',     'dishes',     true, 1048576, array['image/webp']),
  ('packages',   'packages',   true, 1048576, array['image/webp']),
  ('landing',    'landing',    true, 2097152, array['image/webp']),
  ('brand',      'brand',      true, 1048576, array['image/webp', 'image/png', 'image/svg+xml']),
  -- Firma yetkilisi yükler: SVG betik taşıyabileceği için kabul edilmez.
  ('firm-logos', 'firm-logos', true,  524288, array['image/webp', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- storage.objects: yazma catering admin'e; firma yetkilisi yalnızca firm-logos/<kendi firması>/...
-- Okuma için politika gerekmez (public URL); listeleme ve upsert için select politikası.
-- İşlem başına tek politika.
-- ---------------------------------------------------------------------------
do $$
declare
  rule constant text := $r$
    bucket_id = any (array['dishes', 'packages', 'landing', 'brand', 'firm-logos'])
    and (
      (select app.is_catering_admin())
      or (bucket_id = 'firm-logos'
          and (storage.foldername(name))[1] = any ((select app.firm_ids())::text[]))
    )$r$;
begin
  execute format('create policy cma_images_select on storage.objects for select to authenticated using (%s)', rule);
  execute format('create policy cma_images_insert on storage.objects for insert to authenticated with check (%s)', rule);
  execute format('create policy cma_images_update on storage.objects for update to authenticated using (%s) with check (%s)', rule, rule);
  execute format('create policy cma_images_delete on storage.objects for delete to authenticated using (%s)', rule);
end;
$$;

-- ---------------------------------------------------------------------------
-- Firma logosunu seç (firms tablosuna firma yetkilisinin yazma yetkisi yok)
-- ---------------------------------------------------------------------------
create function public.set_firm_logo(p_firm_id uuid, p_key text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not ((select app.is_catering_admin()) or p_firm_id = any (app.firm_ids())) then
    raise exception 'Bu firmanın logosunu değiştirme yetkin yok' using errcode = '42501';
  end if;

  -- null: logoyu kaldır. Aksi halde anahtar bu firmanın klasöründe ve en az bir dosyası yüklü olmalı.
  if p_key is not null and (
    p_key !~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,64}$'
    or split_part(p_key, '/', 1) <> p_firm_id::text
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'firm-logos' and left(o.name, length(p_key) + 1) = p_key || '/'
    )
  ) then
    raise exception 'Logo bulunamadı' using errcode = 'P0001', hint = 'logo_not_found';
  end if;

  update public.firms set logo_path = p_key, updated_at = now() where id = p_firm_id;
end;
$$;

revoke execute on function public.set_firm_logo(uuid, text) from public, anon;
grant execute on function public.set_firm_logo(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Bakım: hiçbir kayıttan başvurulmayan görsel anahtarları (manuel temizlik için listeler).
-- Dosyalar Storage API ile silinir (storage.objects'ten doğrudan silme engelli).
-- security invoker: yalnızca çağıranın görebildiği nesneler ve kayıtlar.
-- ---------------------------------------------------------------------------
create function public.unused_images()
returns table (bucket_id text, image_key text, objects bigint, bytes bigint, last_created timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with refs (bucket, k) as (
    select 'dishes', d.image_path from public.dishes d where d.image_path is not null
    union all select 'packages', p.cover_path from public.packages p where p.cover_path is not null
    union all select 'landing', s.image_path from public.landing_slides s
    union all select 'landing', f.image_path from public.landing_featured f where f.image_path is not null
    union all select 'firm-logos', fi.logo_path from public.firms fi where fi.logo_path is not null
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

revoke execute on function public.unused_images() from public, anon;
grant execute on function public.unused_images() to authenticated, service_role;
