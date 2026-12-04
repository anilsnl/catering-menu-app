-- #20 Menü giriş ekranı: QR'daki firmanın adı ve logosu (oturum açmadan).
-- Yalnızca slug + qr_token birlikte doğruysa bilgi verir; QR'ı olmayan biri firma adlarını tarayamaz.
-- Pasif firma, doğru QR sahibine "inactive" olarak söylenir (çalışan neden giremediğini bilsin).

create function public.firm_login_info(p_slug text, p_qr_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when f.is_active then jsonb_build_object(
          'ok', true,
          'firm', jsonb_build_object('name', f.name, 'slug', f.slug, 'logo_path', f.logo_path),
          'kvkk_url', (select ts.kvkk_url from public.tenant_settings ts where ts.id)
        )
        else jsonb_build_object('ok', false, 'error', 'inactive', 'firm', jsonb_build_object('name', f.name))
      end
      from public.firms f
      where f.slug = lower(btrim(coalesce(p_slug, ''))) and f.qr_token = coalesce(p_qr_token, '')
    ),
    jsonb_build_object('ok', false, 'error', 'invalid')
  );
$$;

revoke execute on function public.firm_login_info(text, text) from public;
grant execute on function public.firm_login_info(text, text) to anon, authenticated, service_role;
