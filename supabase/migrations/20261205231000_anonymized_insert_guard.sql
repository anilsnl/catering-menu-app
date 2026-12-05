-- #152 An employee cannot be inserted already anonymized; only anonymize_employee sets anonymized_at
-- (database review #137).
--
-- employees_anonymized_guard fired on UPDATE only, so a firm admin could insert an employee with anonymized_at
-- set: it could log in, used quota, was hidden from search and could be neither deactivated nor anonymized.
--
-- - The guard now fires BEFORE INSERT as well as BEFORE UPDATE, and its errors carry the hint
--   anonymized_readonly. Only the owner roles may write anonymized_at: anonymize_employee (security definer,
--   owned by postgres) and maintenance such as a backup restore. An anonymized row stays frozen for everyone;
--   the one change the owner roles may make is completing its erasure (see the repair below).
-- - Column privileges: anon and authenticated lose table-wide INSERT and UPDATE on employees and get them back
--   per column, without anonymized_at, so API clients cannot write it at all (permission denied before any
--   trigger runs). The trigger remains the rule for roles that keep table privileges (service_role).
--   A new client-writable employees column needs its own grant here. Clients cannot upsert employees (id is
--   insertable but not updatable); bulk writes go through import_employees.
-- - Data: rows already created through the bug (anonymized_at set, but still active or still holding a name
--   or last 4 digits) still log in and use quota, and nobody could deactivate them. The migration completes
--   their erasure instead of failing: such a row is already marked as erased and can never be un-anonymized,
--   so finishing the erasure (as anonymize_employee would) is the only consistent state, and it ends the
--   hidden account. Failing would block the deploy and leave the operator to repair the rows by hand with the
--   guard in the way. The number of repaired rows is reported as a NOTICE.

create or replace function app.guard_anonymized_employee()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- security invoker: current_user is the caller, or the owner inside anonymize_employee.
  v_owner constant boolean := current_user in ('postgres', 'supabase_admin');
begin
  if tg_op = 'UPDATE' and old.anonymized_at is not null then
    -- Frozen. The owner roles may only complete the erasure (app.repair_anonymized_employees): same id, firm
    -- and anonymization time; name and last 4 digits erased; inactive.
    if not (
      v_owner
      and new.id = old.id
      and new.firm_id = old.firm_id
      and new.anonymized_at = old.anonymized_at
      and new.first_name = '—' and new.last_name = '—' and new.phone_last4 = '0000'
      and not new.is_active
    ) then
      raise exception 'An anonymized employee cannot be changed'
        using errcode = '42501', hint = 'anonymized_readonly';
    end if;
    return new;
  end if;
  if new.anonymized_at is not null and not v_owner then
    raise exception 'Employees are anonymized only through anonymize_employee'
      using errcode = '42501', hint = 'anonymized_readonly';
  end if;
  return new;
end;
$$;
revoke execute on function app.guard_anonymized_employee() from public, anon, authenticated;

drop trigger employees_anonymized_guard on public.employees;
create trigger employees_anonymized_guard
  before insert or update on public.employees
  for each row execute function app.guard_anonymized_employee();

-- The columns the admin screens write (create, edit, deactivate; moving firms is bounded by RLS). id stays
-- insertable for callers that choose the key. last_name_key is generated; created_at and updated_at are set by
-- the database.
revoke insert, update on public.employees from anon, authenticated;
grant insert (id, firm_id, first_name, last_name, phone_last4, is_active) on public.employees to authenticated;
grant update (firm_id, first_name, last_name, phone_last4, is_active) on public.employees to authenticated;

-- Completes the erasure of rows marked anonymized but not erased: name and last 4 digits erased, deactivated,
-- sessions deleted, anonymization time kept. Returns the number of rows repaired. Maintenance only (owner);
-- also safe to run after restoring a backup.
create function app.repair_anonymized_employees()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with repaired as (
    update public.employees
    set first_name = '—', last_name = '—', phone_last4 = '0000', is_active = false, updated_at = now()
    where anonymized_at is not null
      and (is_active or first_name <> '—' or last_name <> '—' or phone_last4 <> '0000')
    returning id
  ),
  revoked as (
    delete from app.employee_sessions s using repaired r where s.employee_id = r.id
  )
  select count(*) into v_count from repaired;
  return v_count;
end;
$$;
revoke execute on function app.repair_anonymized_employees() from public, anon, authenticated;

do $$
declare
  v_count integer := app.repair_anonymized_employees();
begin
  if v_count > 0 then
    raise notice 'Completed the erasure of % employee row(s) marked anonymized but not erased (#152)', v_count;
  end if;
end;
$$;
