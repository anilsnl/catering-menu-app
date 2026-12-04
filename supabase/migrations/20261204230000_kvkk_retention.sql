-- #10 KVKK: veri minimizasyonu ve saklama süreleri. Ayrıntı: docs/kvkk/veri-envanteri.md.
--   login_attempts        90 gün (güvenlik incelemesi için)
--   employee_sessions     süresi dolduktan 1 gün sonra
--   selections            tenant_settings.selection_retention_months (varsayılan 24 ay)
--   çalışan               talep üzerine anonimleştirilir; seçim geçmişi sayılar için korunur

alter table public.tenant_settings
  add column selection_retention_months smallint not null default 24
    check (selection_retention_months between 1 and 120);
alter table public.employees add column anonymized_at timestamptz;

-- ---------------------------------------------------------------------------
-- Günlük temizlik (pg_cron, postgres olarak çalışır)
-- ---------------------------------------------------------------------------
create function app.purge_old_data()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempts bigint;
  v_sessions bigint;
  v_selections bigint;
  v_months smallint;
begin
  delete from public.login_attempts where created_at < now() - interval '90 days';
  get diagnostics v_attempts = row_count;

  delete from app.employee_sessions where expires_at < now() - interval '1 day';
  get diagnostics v_sessions = row_count;

  select selection_retention_months into v_months from public.tenant_settings where id;
  delete from public.selections
  where day < (now() at time zone (select timezone from public.tenant_settings where id))::date
              - make_interval(months => v_months);
  get diagnostics v_selections = row_count;

  return jsonb_build_object(
    'login_attempts', v_attempts, 'employee_sessions', v_sessions, 'selections', v_selections
  );
end;
$$;
revoke execute on function app.purge_old_data() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('cma-purge-old-data', '23 0 * * *', 'select app.purge_old_data()');

-- ---------------------------------------------------------------------------
-- Çalışanı anonimleştir (KVKK silme talebi). Yalnızca catering admin.
-- Satır silinmez: seçimler ona bağlı ve raporlardaki günlük sayılar değişmemeli.
-- ---------------------------------------------------------------------------
create function public.anonymize_employee(p_employee_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not coalesce((select app.is_catering_admin()), false) then
    raise exception 'Çalışanı yalnızca catering yöneticisi anonimleştirebilir' using errcode = '42501';
  end if;

  update public.employees
  set first_name = '—', last_name = '—', phone_last4 = '0000',
      is_active = false, anonymized_at = now(), updated_at = now()
  where id = p_employee_id and anonymized_at is null;

  delete from app.employee_sessions where employee_id = p_employee_id;
end;
$$;
revoke execute on function public.anonymize_employee(uuid) from public, anon;

-- Anonim satır dondurulur: firma yetkilisi RLS ile kendi çalışanını güncelleyebildiği için
-- anonimleştirmeyi geri alamaması ve kendisi "anonim" işaretleyememesi gerekir.
create function app.guard_anonymized_employee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.anonymized_at is not null then
    raise exception 'Anonimleştirilmiş çalışan değiştirilemez' using errcode = '42501';
  end if;
  if new.anonymized_at is not null and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Anonimleştirme yalnızca anonymize_employee ile yapılır' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function app.guard_anonymized_employee() from public, anon, authenticated;
create trigger employees_anonymized_guard
  before update on public.employees
  for each row execute function app.guard_anonymized_employee();
grant execute on function public.anonymize_employee(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Giriş ekranı için herkese açık ayarlar (oturum yokken). Yalnızca yayınlanabilir alanlar.
-- ---------------------------------------------------------------------------
create function public.public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('kvkk_url', ts.kvkk_url, 'timezone', ts.timezone)
  from public.tenant_settings ts where ts.id;
$$;
revoke execute on function public.public_settings() from public;
grant execute on function public.public_settings() to anon, authenticated, service_role;
