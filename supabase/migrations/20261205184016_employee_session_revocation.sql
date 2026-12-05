-- #144 Revoke employee sessions on credential or status changes (security review #137, OWASP ASVS 4.0.3 V3.3).
--
-- Employee sessions (ADR 0003) used to end only on logout, anonymization and the nightly purge. Changing an
-- employee's last name or last 4 digits kept their sessions, deactivating and reactivating an employee or a firm
-- brought the old sessions back, and no admin action could sign an employee out. Now:
--
-- - An employee's sessions are deleted when the employee is deactivated or when a login credential changes:
--   last_name, phone_last4 (the login key) or firm_id (the firm whose QR the session was opened with).
-- - A firm's sessions are deleted when the firm is deactivated or its QR is rotated (any change of qr_token, through
--   rotate_firm_qr or directly): employees sign in again with the new poster. Owner decision of 2026-12-05,
--   knowledge/raw/2026-12-05-owner-answers-sessions-and-days.md (#178). This replaces the note on rotate_firm_qr
--   (migration firm_short_code) that open sessions survive a rotation.
-- - sign_out_employee(id) lets an admin end every session of one employee. Scope is the employees RLS policy,
--   applied explicitly: catering admin all employees, firm admin employees of their own firms. Another firm's
--   employee is reported as not found, as RLS would hide it, so the call does not reveal that it exists.
-- - settings_audit records, per employee (row_key = employee id, actor = app.current_actor()):
--   credential changes (which credential and when; last_name and phone_last4 values are not stored because the
--   old values are login credentials and the audit must hold no names or digits; firm changes keep the old and
--   new firm id), admin sign-outs (number of sessions ended) and anonymization (when).
-- - settings_audit also records QR rotations, per firm (table_name firms, row_key = firm id): {"qr_token": {}}, who
--   and when. The token is a login secret and stays out of the audit, as in firms_audit (settings_audit migration).
-- - KVKK (docs/kvkk/veri-envanteri.md): these entries link an employee id to firm moves and dates, so they are
--   kept only while the employee exists. anonymize_employee deletes them and keeps one entry recording the
--   anonymization itself (who, when), which is the accountability record for the erasure.
--
-- Deleting the session rows (rather than filtering them in app.session) makes revocation permanent: a later
-- reactivation does not revive a token issued before it. employee_login locks the matched employee row
-- (migration login_lockout_shared_key, #142), so a login in flight cannot slip a session past these triggers.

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
  after update of is_active, qr_token on public.firms
  for each row
  when ((old.is_active and not new.is_active) or old.qr_token is distinct from new.qr_token)
  execute function app.revoke_firm_sessions();

-- Sessions that the triggers above would already have deleted: the employee or the firm is inactive, or the
-- employee has moved to another firm since signing in.
delete from app.employee_sessions s
using public.employees e, public.firms f
where e.id = s.employee_id
  and f.id = s.firm_id
  and (not e.is_active or not f.is_active or e.firm_id <> s.firm_id);

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------

-- Employee entries are looked up by employee (anonymization deletes them; a per-employee history view).
create index settings_audit_row_idx on public.settings_audit (table_name, row_key);

-- One entry per update that changes a credential or anonymizes the employee. Anonymization gets its own entry
-- shape, {"anonymized_at": {"old": null, "new": <time>}}, rather than looking like a credential edit; the erased
-- values are not recorded. Otherwise firm_id keeps its old and new value and last_name / phone_last4 are
-- recorded as {} (changed, value withheld). Same table and shape as app.audit_settings; actor as
-- app.audit_admin_change (the signed-in user, or app.actor on the service role path, else empty).
create function app.audit_employee_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch jsonb := '{}';
begin
  if old.anonymized_at is null and new.anonymized_at is not null then
    ch := jsonb_build_object('anonymized_at', jsonb_build_object('old', null, 'new', new.anonymized_at));
  else
    if old.last_name is distinct from new.last_name then
      ch := ch || jsonb_build_object('last_name', '{}'::jsonb);
    end if;
    if old.phone_last4 is distinct from new.phone_last4 then
      ch := ch || jsonb_build_object('phone_last4', '{}'::jsonb);
    end if;
    if old.firm_id is distinct from new.firm_id then
      ch := ch || jsonb_build_object('firm_id', jsonb_build_object('old', old.firm_id, 'new', new.firm_id));
    end if;
  end if;
  if ch <> '{}' then
    insert into public.settings_audit (actor, table_name, row_key, action, changes)
    values (app.current_actor(), tg_table_name, new.id::text, 'update', ch);
  end if;
  return null;
end;
$$;
revoke execute on function app.audit_employee_change() from public, anon, authenticated;

create trigger employees_audit
  after update of last_name, phone_last4, firm_id, anonymized_at on public.employees
  for each row
  when (
    old.last_name is distinct from new.last_name
    or old.phone_last4 is distinct from new.phone_last4
    or old.firm_id is distinct from new.firm_id
    or old.anonymized_at is distinct from new.anonymized_at
  )
  execute function app.audit_employee_change();

-- A QR rotation: {"qr_token": {}} (changed, value withheld). firms_audit leaves qr_token out on purpose; the
-- rotation itself (who, when) is the accountability record, since it now signs out every employee of the firm.
create function app.audit_firm_qr_rotation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.settings_audit (actor, table_name, row_key, action, changes)
  values (app.current_actor(), tg_table_name, new.id::text, 'update', jsonb_build_object('qr_token', '{}'::jsonb));
  return null;
end;
$$;
revoke execute on function app.audit_firm_qr_rotation() from public, anon, authenticated;

create trigger firms_audit_qr_rotation
  after update of qr_token on public.firms
  for each row
  when (old.qr_token is distinct from new.qr_token)
  execute function app.audit_firm_qr_rotation();

-- ---------------------------------------------------------------------------
-- Admin sign-out
-- ---------------------------------------------------------------------------

-- Returns the number of sessions deleted (0 if the employee had none).
-- Errors: 42501 hint forbidden (not a catering or firm admin); P0001 hint not_found (no such employee in the
-- caller's scope).
-- A sign-out that ended sessions is audited as {"sessions": {"old": <count>, "new": 0}} with action 'update':
-- the employee row stays, what changed is their open-session count. A call that ended nothing changed nothing
-- and is not recorded.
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

  if v_count > 0 then
    insert into public.settings_audit (actor, table_name, row_key, action, changes)
    values (app.current_actor(), 'employees', p_employee_id::text, 'update',
            jsonb_build_object('sessions', jsonb_build_object('old', v_count, 'new', 0)));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.sign_out_employee(uuid) from public, anon;
grant execute on function public.sign_out_employee(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Anonymization removes the employee's audit history
-- ---------------------------------------------------------------------------

-- As in 20261204172756_kvkk_retention.sql (catering admin only; a missing or already anonymized employee is a
-- no-op), plus: the row is locked first, and the employee's earlier settings_audit entries are deleted before
-- the update, whose audit trigger then writes the single anonymization entry. The message is now English and
-- carries the hint forbidden.
create or replace function public.anonymize_employee(p_employee_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not coalesce((select app.is_catering_admin()), false) then
    raise exception 'Only a catering admin can anonymize an employee' using errcode = '42501', hint = 'forbidden';
  end if;

  perform 1 from public.employees where id = p_employee_id and anonymized_at is null for update;
  if not found then
    return;
  end if;

  delete from public.settings_audit where table_name = 'employees' and row_key = p_employee_id::text;

  update public.employees
  set first_name = '—', last_name = '—', phone_last4 = '0000',
      is_active = false, anonymized_at = now(), updated_at = now()
  where id = p_employee_id;

  delete from app.employee_sessions where employee_id = p_employee_id;
end;
$$;
