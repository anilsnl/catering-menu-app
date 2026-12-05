-- #144 Revoke employee sessions on credential or status changes (security review #137, OWASP ASVS 4.0.3 V3.3).
--
-- Employee sessions (ADR 0003) used to end only on logout, anonymization and the nightly purge. Changing an
-- employee's last name or last 4 digits kept their sessions, deactivating and reactivating an employee or a firm
-- brought the old sessions back, and no admin action could sign an employee out. Now:
--
-- - An employee's sessions are deleted when the employee is deactivated or when a login credential changes:
--   last_name, phone_last4 (the login key) or firm_id (the firm whose QR the session was opened with).
-- - A firm's sessions are deleted when the firm is deactivated.
-- - sign_out_employee(id) lets an admin end every session of one employee. Scope is the employees RLS policy,
--   applied explicitly: catering admin all employees, firm admin employees of their own firms. Another firm's
--   employee is reported as not found, as RLS would hide it, so the call does not reveal that it exists.
-- - Credential changes are recorded in settings_audit (who, when, which credential). The last name and the last
--   4 digits are not stored: the audit is kept indefinitely and holds no employee personal data
--   (docs/kvkk/veri-envanteri.md), and the old values are login credentials. Firm changes keep old/new firm ids.
--
-- Deleting the rows (rather than filtering them in app.session) makes revocation permanent: a later
-- reactivation does not revive a token issued before it.

-- ---------------------------------------------------------------------------
-- Revocation triggers
-- ---------------------------------------------------------------------------

-- security definer: app.employee_sessions is not accessible to API roles.
create function app.revoke_employee_sessions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from app.employee_sessions where employee_id = new.id;
  return null;
end;
$$;
revoke execute on function app.revoke_employee_sessions() from public, anon, authenticated;

create trigger employees_revoke_sessions
  after update of is_active, last_name, phone_last4, firm_id on public.employees
  for each row
  when (
    (old.is_active and not new.is_active)
    or old.last_name is distinct from new.last_name
    or old.phone_last4 is distinct from new.phone_last4
    or old.firm_id is distinct from new.firm_id
  )
  execute function app.revoke_employee_sessions();

create function app.revoke_firm_sessions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from app.employee_sessions where firm_id = new.id;
  return null;
end;
$$;
revoke execute on function app.revoke_firm_sessions() from public, anon, authenticated;

create trigger firms_revoke_sessions
  after update of is_active on public.firms
  for each row
  when (old.is_active and not new.is_active)
  execute function app.revoke_firm_sessions();

-- Sessions that the triggers above would already have deleted: the employee or the firm is inactive, or the
-- employee has moved to another firm since signing in.
delete from app.employee_sessions s
using public.employees e, public.firms f
where e.id = s.employee_id
  and f.id = s.firm_id
  and (not e.is_active or not f.is_active or e.firm_id <> s.firm_id);

-- ---------------------------------------------------------------------------
-- Credential audit
-- ---------------------------------------------------------------------------

-- Records which credential columns changed. firm_id keeps its old and new value; last_name and phone_last4 are
-- recorded as {} (changed, value withheld). Same table and shape as app.audit_settings, actor as
-- app.audit_admin_change (the signed-in user, or app.actor on the service role path, else empty).
create function app.audit_employee_credentials()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch jsonb := '{}';
begin
  if old.last_name is distinct from new.last_name then
    ch := ch || jsonb_build_object('last_name', '{}'::jsonb);
  end if;
  if old.phone_last4 is distinct from new.phone_last4 then
    ch := ch || jsonb_build_object('phone_last4', '{}'::jsonb);
  end if;
  if old.firm_id is distinct from new.firm_id then
    ch := ch || jsonb_build_object('firm_id', jsonb_build_object('old', old.firm_id, 'new', new.firm_id));
  end if;
  if ch <> '{}' then
    insert into public.settings_audit (actor, table_name, row_key, action, changes)
    values (app.current_actor(), tg_table_name, new.id::text, 'update', ch);
  end if;
  return null;
end;
$$;
revoke execute on function app.audit_employee_credentials() from public, anon, authenticated;

create trigger employees_credentials_audit
  after update of last_name, phone_last4, firm_id on public.employees
  for each row execute function app.audit_employee_credentials();

-- ---------------------------------------------------------------------------
-- Admin sign-out
-- ---------------------------------------------------------------------------

-- Returns the number of sessions deleted (0 if the employee had none).
-- Errors: 42501 hint forbidden (not a catering or firm admin); P0001 hint not_found (no such employee in the
-- caller's scope).
create function public.sign_out_employee(p_employee_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_admin boolean := coalesce(app.is_catering_admin(), false);
  v_firms uuid[] := app.firm_ids();
  v_count integer;
begin
  if not (v_admin or cardinality(v_firms) > 0) then
    raise exception 'Only a catering admin or a firm admin can sign out employees'
      using errcode = '42501', hint = 'forbidden';
  end if;

  perform 1
  from public.employees e
  where e.id = p_employee_id and (v_admin or e.firm_id = any (v_firms));
  if not found then
    raise exception 'Employee not found' using errcode = 'P0001', hint = 'not_found';
  end if;

  delete from app.employee_sessions where employee_id = p_employee_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.sign_out_employee(uuid) from public, anon;
grant execute on function public.sign_out_employee(uuid) to authenticated, service_role;
