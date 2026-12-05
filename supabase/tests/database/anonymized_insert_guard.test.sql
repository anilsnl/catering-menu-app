-- #152 An employee cannot be inserted already anonymized, and clients cannot set anonymized_at at all; only
-- anonymize_employee anonymizes.
-- Run with `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

-- SQLSTATE and hint of calls that are expected to fail, by case.
create temp table h (name text primary key, state text, hint text);
grant all on h to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm-admin@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 20);
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '1001'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Ayse', 'Demir', '1002');

-- ---------------------------------------------------------------------------
-- Column privileges: API roles cannot write anonymized_at; the columns the admin screens write stay writable
-- ---------------------------------------------------------------------------
select ok(
  not has_column_privilege('authenticated', 'public.employees', 'anonymized_at', 'INSERT')
  and not has_column_privilege('authenticated', 'public.employees', 'anonymized_at', 'UPDATE')
  and not has_column_privilege('anon', 'public.employees', 'anonymized_at', 'INSERT')
  and not has_column_privilege('anon', 'public.employees', 'anonymized_at', 'UPDATE'),
  'anon and authenticated have no INSERT or UPDATE privilege on anonymized_at');
select ok(
  has_column_privilege('authenticated', 'public.employees', 'first_name', 'INSERT')
  and has_column_privilege('authenticated', 'public.employees', 'last_name', 'UPDATE')
  and has_column_privilege('authenticated', 'public.employees', 'phone_last4', 'UPDATE')
  and has_column_privilege('authenticated', 'public.employees', 'is_active', 'UPDATE'),
  'authenticated keeps INSERT and UPDATE on the employee fields the admin screens write');

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$insert into public.employees (firm_id, first_name, last_name, phone_last4, anonymized_at)
    values ('00000000-0000-0000-0000-00000000f001', 'Ghost', 'Anon', '9000', now())$$,
  '42501', null, 'anon cannot insert an anonymized employee');
reset role;

-- ---------------------------------------------------------------------------
-- Firm admin (own firm)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok(
  $$insert into public.employees (id, firm_id, first_name, last_name, phone_last4, anonymized_at)
    values ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-00000000f001', 'Ghost', 'Firm', '9001', now())$$,
  '42501', null, 'a firm admin cannot insert an anonymized employee into their own firm');
select throws_ok(
  $$update public.employees set anonymized_at = now() where id = '00000000-0000-0000-0000-00000000e002'$$,
  '42501', null, 'a firm admin cannot set anonymized_at on their own employee');
select lives_ok(
  $$insert into public.employees (firm_id, first_name, last_name, phone_last4)
    values ('00000000-0000-0000-0000-00000000f001', 'Elif', 'Celik', '1003')$$,
  'a firm admin still adds an ordinary employee');
reset role;

-- ---------------------------------------------------------------------------
-- Catering admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$insert into public.employees (id, firm_id, first_name, last_name, phone_last4, anonymized_at)
    values ('00000000-0000-0000-0000-00000000e102', '00000000-0000-0000-0000-00000000f001', 'Ghost', 'Admin', '9002', now())$$,
  '42501', null, 'the catering admin cannot insert an anonymized employee');
select throws_ok(
  $$update public.employees set anonymized_at = now() where id = '00000000-0000-0000-0000-00000000e002'$$,
  '42501', null, 'the catering admin cannot set anonymized_at directly');
reset role;

select is_empty(
  $$select 1 from public.employees where id in ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-00000000e102')
    or (id = '00000000-0000-0000-0000-00000000e002' and anonymized_at is not null)$$,
  'no anonymized employee was created and none was marked directly');

-- ---------------------------------------------------------------------------
-- The trigger guard, for roles that keep table privileges (service_role) and for clients editing an
-- anonymized row; the UI maps the hint
-- ---------------------------------------------------------------------------
set local role service_role;
do $$
declare s text; v text;
begin
  insert into public.employees (firm_id, first_name, last_name, phone_last4, anonymized_at)
  values ('00000000-0000-0000-0000-00000000f001', 'Ghost', 'Service', '9003', now());
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('service_role_insert', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'service_role_insert'$$,
  $$values ('42501'::text, 'anonymized_readonly'::text)$$,
  'the service role cannot insert an anonymized employee either (BEFORE INSERT guard)');
do $$
declare s text; v text;
begin
  update public.employees set anonymized_at = now() where id = '00000000-0000-0000-0000-00000000e002';
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('service_role_update', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'service_role_update'$$,
  $$values ('42501'::text, 'anonymized_readonly'::text)$$,
  'the service role cannot set anonymized_at directly (BEFORE UPDATE guard)');
reset role;

-- ---------------------------------------------------------------------------
-- anonymize_employee still works and freezes the row
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$select public.anonymize_employee('00000000-0000-0000-0000-00000000e001')$$,
  '42501', null, 'a firm admin cannot call anonymize_employee');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.anonymize_employee('00000000-0000-0000-0000-00000000e001')$$,
  'the catering admin anonymizes an employee through anonymize_employee');
reset role;
select results_eq(
  $$select first_name, last_name, phone_last4, is_active, anonymized_at is not null
    from public.employees where id = '00000000-0000-0000-0000-00000000e001'$$,
  $$values ('—'::text, '—'::text, '0000'::bpchar, false, true)$$,
  'anonymize_employee erases the name and last 4 digits, deactivates and marks the employee');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.anonymize_employee('00000000-0000-0000-0000-00000000e001')$$,
  'anonymizing an anonymized employee again is a no-op');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
do $$
declare s text; v text;
begin
  update public.employees set is_active = true where id = '00000000-0000-0000-0000-00000000e001';
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('firm_admin_reactivate_anonymized', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'firm_admin_reactivate_anonymized'$$,
  $$values ('42501'::text, 'anonymized_readonly'::text)$$,
  'a firm admin cannot reactivate an anonymized employee (hint anonymized_readonly)');
reset role;

-- ---------------------------------------------------------------------------
-- Maintenance (postgres): restoring a backup inserts anonymized rows, so the owner role may
-- ---------------------------------------------------------------------------
select lives_ok(
  $$insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active, anonymized_at)
    values ('00000000-0000-0000-0000-00000000e103', '00000000-0000-0000-0000-00000000f001', '—', '—', '0000', false, now())$$,
  'the postgres role can insert an anonymized row (backup restore)');
select throws_ok(
  $$update public.employees set first_name = 'Back' where id = '00000000-0000-0000-0000-00000000e103'$$,
  '42501', null, 'an anonymized row stays frozen, even for the postgres role');

select * from finish();
rollback;
