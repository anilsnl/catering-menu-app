-- #152 An employee cannot be inserted already anonymized; only anonymize_employee sets anonymized_at
-- (database review #137).
--
-- employees_anonymized_guard fired on UPDATE only, so a firm admin could insert an employee with anonymized_at
-- set: it could log in, used quota, was hidden from search and could be neither deactivated nor anonymized.
--
-- - The guard now fires BEFORE INSERT as well as BEFORE UPDATE, and its errors carry the hint
--   anonymized_readonly. Only the owner roles may write anonymized_at: anonymize_employee (security definer,
--   owned by postgres) and maintenance such as a backup restore. An anonymized row stays frozen for everyone.
-- - Column privileges: anon and authenticated lose table-wide INSERT and UPDATE on employees and get them back
--   per column, without anonymized_at, so API clients cannot write it at all (permission denied before any
--   trigger runs). The trigger remains the rule for roles that keep table privileges (service_role).
--   A new client-writable employees column needs its own grant here.

create or replace function app.guard_anonymized_employee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.anonymized_at is not null then
    raise exception 'An anonymized employee cannot be changed'
      using errcode = '42501', hint = 'anonymized_readonly';
  end if;
  -- security invoker: current_user is the caller, or the owner inside anonymize_employee.
  if new.anonymized_at is not null and current_user not in ('postgres', 'supabase_admin') then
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
