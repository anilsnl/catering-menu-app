-- #28 Landing yayını. Yayınla → Edge Function `publish-landing` → Cloudflare Pages deploy hook.
-- Bu migration: "yayınlanmamış değişiklik var mı" bilgisi ve yayın zamanının kaydı.

alter table public.landing_settings add column content_changed_at timestamptz;

-- Landing içeriğindeki her değişiklik (silme dahil) zamanı günceller. Saat: clock_timestamp(),
-- aynı transaction'daki yayın ve değişiklik birbirinden ayrılabilsin.
create function app.touch_landing_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.landing_settings set content_changed_at = clock_timestamp() where id;
  return null;
end;
$$;
revoke execute on function app.touch_landing_content() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['landing_slides', 'landing_featured', 'landing_contacts'] loop
    execute format(
      'create trigger landing_content_changed after insert or update or delete on public.%I
         for each statement execute function app.touch_landing_content()', t);
  end loop;
end;
$$;

-- Genel ayarlar: yalnızca içerik kolonları değişince (yayın zamanı yazmak değişiklik sayılmaz).
create trigger landing_settings_content_changed
  after update of slogan_i18n, whatsapp_phone, whatsapp_message_i18n, address, map_url,
    opening_hours_i18n, show_client_logos on public.landing_settings
  for each row execute function app.touch_landing_content();

-- Öne çıkan yemeğin adı/görseli değişirse landing de eskir.
create function app.touch_landing_for_dish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.landing_featured f where f.dish_id = new.id) then
    update public.landing_settings set content_changed_at = clock_timestamp() where id;
  end if;
  return null;
end;
$$;
revoke execute on function app.touch_landing_for_dish() from public, anon, authenticated;
create trigger dishes_landing_changed
  after update of name_i18n, image_path, tags, is_active on public.dishes
  for each row execute function app.touch_landing_for_dish();

-- Admin ekranı için durum.
create function public.landing_status()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform app.require_catering_admin();
  return (
    select jsonb_build_object(
      'last_published_at', ls.last_published_at,
      'content_changed_at', ls.content_changed_at,
      'has_unpublished_changes',
        coalesce(ls.content_changed_at > coalesce(ls.last_published_at, '-infinity'), false)
    )
    from public.landing_settings ls where ls.id
  );
end;
$$;
revoke execute on function public.landing_status() from public, anon;
grant execute on function public.landing_status() to authenticated, service_role;

-- Yayın zamanını yalnızca Edge Function (service role) yazar; deploy hook başarıyla çağrıldıktan sonra.
create function public.mark_landing_published()
returns timestamptz
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.landing_settings set last_published_at = clock_timestamp() where id
  returning last_published_at;
$$;
revoke execute on function public.mark_landing_published() from public, anon, authenticated;
grant execute on function public.mark_landing_published() to service_role;
