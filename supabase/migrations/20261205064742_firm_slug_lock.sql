-- #99 Firma adresi (slug) ilk kayıttan sonra kilitli (karar: open-questions 26).
--
-- Basılı QR'lar ve afişler /<slug>?q=<token> adresini gösterir; adres değişirse hepsi bozulur. Firma adı
-- değişse de adres aynı kalır. Bakım için (ör. yanlış yazılmış ve henüz basılmamış adres) yalnızca açıkça
-- istenirse atlanır:
--   set local app.bypass_slug_lock = 'on';  -- sadece postgres/service_role oturumlarında

create function app.slug_lock_bypassed()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_setting('app.bypass_slug_lock', true) = 'on'
    and current_user in ('postgres', 'service_role', 'supabase_admin');
$$;
revoke execute on function app.slug_lock_bypassed() from public;
grant execute on function app.slug_lock_bypassed() to anon, authenticated, service_role;

-- Trigger security invoker kalmalı; yoksa current_user her zaman sahip olurdu ve herkes atlayabilirdi.
create function public.enforce_firm_slug_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug and not app.slug_lock_bypassed() then
    raise exception 'Firma adresi ilk kayıttan sonra değiştirilemez'
      using errcode = 'P0001', hint = 'slug_readonly';
  end if;
  return new;
end;
$$;

create trigger firms_slug_lock
  before update of slug on public.firms
  for each row execute function public.enforce_firm_slug_lock();

comment on column public.firms.slug is
  'Firma adresi: menu.<alan-adı>/<slug>. Basılı QR''lar buna bağlı; ilk kayıttan sonra değişmez (#99).';
