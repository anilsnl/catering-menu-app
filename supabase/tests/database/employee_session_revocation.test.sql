-- #144 Employee sessions are revoked when credentials or status change, when the firm is deactivated or its QR is
-- rotated, and when an admin signs the employee out. Credential changes, QR rotations, sign-outs and anonymization
-- are audited without storing personal data or tokens, and anonymization removes the employee's earlier audit entries.
-- Run with `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(51);

-- SQLSTATE and hint of calls that are expected to fail, by case.
create temp table h (name text primary key, state text, hint text);
grant all on h to public;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm-admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'no-role@test.local', 'authenticated', 'authenticated');
insert into public.profiles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'catering_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'firm_admin');
insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a001', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota) values
  ('00000000-0000-0000-0000-00000000f001', 'Aksoy Lojistik', 'test-aksoy', '00000000-0000-0000-0000-00000000a001', 20),
  ('00000000-0000-0000-0000-00000000f002', 'Bereket Tekstil', 'test-bereket', '00000000-0000-0000-0000-00000000a001', 20),
  ('00000000-0000-0000-0000-00000000f003', 'Ceylan Gida', 'test-ceylan', '00000000-0000-0000-0000-00000000a001', 20),
  ('00000000-0000-0000-0000-00000000f004', 'Deniz Gida', 'test-deniz', '00000000-0000-0000-0000-00000000a001', 20),
  ('00000000-0000-0000-0000-00000000f005', 'Ekin Gida', 'test-ekin', '00000000-0000-0000-0000-00000000a001', 20),
  ('00000000-0000-0000-0000-00000000f006', 'Fidan Tekstil', 'test-fidan', '00000000-0000-0000-0000-00000000a001', 20);
-- The firm admin manages f001 and f004; f002 is another firm.
insert into public.firm_admins (user_id, firm_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f004');
insert into public.employees (id, firm_id, first_name, last_name, phone_last4) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000f001', 'Mehmet', 'Kaya', '1001'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000f001', 'Ayse', 'Demir', '1002'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000f001', 'Elif', 'Celik', '1003'),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-00000000f001', 'Can', 'Yilmaz', '1004'),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-00000000f001', 'Zeynep', 'Aydin', '1005'),
  ('00000000-0000-0000-0000-00000000e006', '00000000-0000-0000-0000-00000000f001', 'Kerem', 'Ozturk', '1006'),
  ('00000000-0000-0000-0000-00000000e007', '00000000-0000-0000-0000-00000000f002', 'Selin', 'Arslan', '1007'),
  ('00000000-0000-0000-0000-00000000e008', '00000000-0000-0000-0000-00000000f003', 'Burak', 'Koc', '1008'),
  ('00000000-0000-0000-0000-00000000e009', '00000000-0000-0000-0000-00000000f001', 'Deniz', 'Sahin', '1009'),
  ('00000000-0000-0000-0000-00000000e010', '00000000-0000-0000-0000-00000000f001', 'Ece', 'Kurt', '1010'),
  ('00000000-0000-0000-0000-00000000e011', '00000000-0000-0000-0000-00000000f001', 'Onur', 'Polat', '1011'),
  ('00000000-0000-0000-0000-00000000e012', '00000000-0000-0000-0000-00000000f005', 'Gul', 'Erdem', '1012'),
  ('00000000-0000-0000-0000-00000000e013', '00000000-0000-0000-0000-00000000f006', 'Hakan', 'Tas', '1013');

-- One session per employee (two for e009). Only the token's sha256 is stored, as employee_login does.
create temp table tok (employee_id uuid, token text);
grant select on tok to public;
insert into tok
select ('00000000-0000-0000-0000-00000000e00' || g)::uuid, repeat(g::text, 64) from generate_series(1, 9) g;
insert into tok values
  ('00000000-0000-0000-0000-00000000e009', repeat('a', 64)),
  ('00000000-0000-0000-0000-00000000e010', repeat('b', 64)),
  ('00000000-0000-0000-0000-00000000e011', repeat('c', 64)),
  ('00000000-0000-0000-0000-00000000e012', repeat('e', 64)),
  ('00000000-0000-0000-0000-00000000e013', repeat('f', 64));
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at)
select sha256(convert_to(t.token, 'UTF8')), t.employee_id, e.firm_id, now() + interval '1 day'
from tok t join public.employees e on e.id = t.employee_id;

-- Session rows readable from any role (the view runs with its owner's privileges).
create temp view sess as select employee_id from app.employee_sessions;
grant select on sess to public;

-- ---------------------------------------------------------------------------
-- anon (the employee's own role: an employee holds a session token, not a JWT)
-- ---------------------------------------------------------------------------
set local role anon;
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e001'), null) ->> 'ok',
  'true', 'baseline: the employee session token is valid');
select throws_ok($$select public.sign_out_employee('00000000-0000-0000-0000-00000000e006')$$,
  '42501', null, 'anon, even with a valid session token, cannot call sign_out_employee');
reset role;

-- ---------------------------------------------------------------------------
-- Firm admin, own firms: credential and status changes through the employees table
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

update public.employees set last_name = 'Kayahan' where id = '00000000-0000-0000-0000-00000000e001';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e001'), 0,
  'changing the last name deletes the sessions');

update public.employees set phone_last4 = '2002' where id = '00000000-0000-0000-0000-00000000e002';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e002'), 0,
  'changing the last 4 digits deletes the sessions');

update public.employees set is_active = false where id = '00000000-0000-0000-0000-00000000e003';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e003'), 0,
  'deactivating the employee deletes the sessions');
update public.employees set is_active = true where id = '00000000-0000-0000-0000-00000000e003';

update public.employees set first_name = 'Zehra' where id = '00000000-0000-0000-0000-00000000e005';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e005'), 1,
  'changing only the first name keeps the sessions');

update public.employees set firm_id = '00000000-0000-0000-0000-00000000f004' where id = '00000000-0000-0000-0000-00000000e010';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e010'), 0,
  'a firm admin moving an employee between two of their own firms deletes the sessions');

-- Another firm's employee is invisible under RLS: the update touches no row and no session.
update public.employees set last_name = 'Aslan' where id = '00000000-0000-0000-0000-00000000e007';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e007'), 1,
  'a firm admin cannot revoke the sessions of another firm''s employee by editing it');

-- ---------------------------------------------------------------------------
-- Firm admin: sign_out_employee
-- ---------------------------------------------------------------------------
select is(public.sign_out_employee('00000000-0000-0000-0000-00000000e009'), 2,
  'a firm admin signs out an employee of their own firm (returns the number of revoked sessions)');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e009'), 0,
  'every session of that employee is deleted');
select is(public.sign_out_employee('00000000-0000-0000-0000-00000000e009'), 0,
  'signing out an employee without sessions is a no-op');

do $$
declare s text; v text;
begin
  perform public.sign_out_employee('00000000-0000-0000-0000-00000000e007');
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('firm_admin_other_firm', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'firm_admin_other_firm'$$,
  $$values ('P0001'::text, 'not_found'::text)$$,
  'another firm''s employee is reported as not found, as under RLS (no existence oracle)');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e007'), 1,
  'the other firm''s employee keeps their session');
reset role;

-- ---------------------------------------------------------------------------
-- The employee's view: revoked tokens stay revoked after reactivation
-- ---------------------------------------------------------------------------
set local role anon;
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e001'), null) ->> 'error',
  'session_invalid', 'the token of an employee whose last name changed is rejected');
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e003'), null) ->> 'error',
  'session_invalid', 'reactivating the employee does not bring the old session back');
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e009' limit 1), null) ->> 'error',
  'session_invalid', 'the token of a signed-out employee is rejected');
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e005'), null) ->> 'ok',
  'true', 'the token of an employee whose first name changed still works');
reset role;

-- ---------------------------------------------------------------------------
-- Catering admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

update public.employees set firm_id = '00000000-0000-0000-0000-00000000f002' where id = '00000000-0000-0000-0000-00000000e004';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e004'), 0,
  'moving the employee to another firm deletes the sessions');

update public.firms set is_active = false where id = '00000000-0000-0000-0000-00000000f003';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e008'), 0,
  'deactivating the firm deletes its employees'' sessions');
update public.firms set is_active = true where id = '00000000-0000-0000-0000-00000000f003';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e008'), 0,
  'reactivating the firm does not bring the sessions back');
update public.firms set name = 'Aksoy Lojistik A.S.' where id = '00000000-0000-0000-0000-00000000f001';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e006'), 1,
  'other firm changes and other firms'' deactivation keep unrelated sessions');

select is(public.sign_out_employee('00000000-0000-0000-0000-00000000e007'), 1,
  'the catering admin signs out an employee of any firm');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e007'), 0,
  'the signed-out employee has no session left');

do $$
declare s text; v text;
begin
  perform public.sign_out_employee('00000000-0000-0000-0000-0000000000e0');
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('catering_admin_missing', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'catering_admin_missing'$$,
  $$values ('P0001'::text, 'not_found'::text)$$, 'an unknown employee id is not_found');

-- QR rotation (owner decision, see the migration header): the firm's employees sign in again with the new poster.
select lives_ok($$select public.rotate_firm_qr('00000000-0000-0000-0000-00000000f005')$$,
  'the catering admin rotates a firm''s QR');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e012'), 0,
  'rotating the QR deletes the sessions of the firm''s employees');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e013'), 1,
  'rotating one firm''s QR keeps other firms'' sessions');
reset role;

set local role anon;
select is(public.employee_week((select token from tok where employee_id = '00000000-0000-0000-0000-00000000e012'), null) ->> 'error',
  'session_invalid', 'a token issued before the QR rotation is rejected');
reset role;

-- ---------------------------------------------------------------------------
-- Account without a role
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
do $$
declare s text; v text;
begin
  perform public.sign_out_employee('00000000-0000-0000-0000-00000000e006');
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('no_role', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'no_role'$$,
  $$values ('42501'::text, 'forbidden'::text)$$, 'an account without an admin role is forbidden');
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e006'), 1,
  'a forbidden call deletes nothing');
reset role;

-- ---------------------------------------------------------------------------
-- service_role: no user, so no admin scope; on this path the actor comes from app.actor
-- ---------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{}';
set local app.actor = '00000000-0000-0000-0000-0000000000a1';
do $$
declare s text; v text;
begin
  perform public.sign_out_employee('00000000-0000-0000-0000-00000000e011');
exception when others then
  get stacked diagnostics s = returned_sqlstate, v = pg_exception_hint;
  insert into h values ('service_role', s, v);
end;
$$;
select results_eq($$select state, hint from h where name = 'service_role'$$,
  $$values ('42501'::text, 'forbidden'::text)$$, 'the service role cannot call sign_out_employee');
update public.employees set last_name = 'Polatkan' where id = '00000000-0000-0000-0000-00000000e011';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e011'), 0,
  'a service role change of the last name deletes the sessions');
set local app.actor = '';
reset role;

-- ---------------------------------------------------------------------------
-- Audit: who changed which credential and when; the values are never stored
-- ---------------------------------------------------------------------------
select results_eq(
  $$select actor, action, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e001'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, 'update'::text, '{"last_name": {}}'::jsonb)$$,
  'a last name change is recorded with the actor and without the names');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e002'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, '{"phone_last4": {}}'::jsonb)$$,
  'a last 4 digits change is recorded without the digits');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e004'$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid,
            '{"firm_id": {"old": "00000000-0000-0000-0000-00000000f001", "new": "00000000-0000-0000-0000-00000000f002"}}'::jsonb)$$,
  'a firm change is recorded with the old and new firm');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e010'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid,
            '{"firm_id": {"old": "00000000-0000-0000-0000-00000000f001", "new": "00000000-0000-0000-0000-00000000f004"}}'::jsonb)$$,
  'a firm admin''s move between their own firms is recorded with the firm admin as actor');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e011'$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, '{"last_name": {}}'::jsonb)$$,
  'on the service role path the actor is app.actor (app.current_actor(), not auth.uid())');
select is_empty(
  $$select 1 from public.settings_audit where table_name = 'employees'
    and row_key in ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-00000000e005')$$,
  'status and first name changes are not credential changes and are not audited');

-- Sign-outs: one entry per call that ended sessions (the no-op call and the forbidden calls leave none).
select results_eq(
  $$select actor, action, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e009'$$,
  $$values ('00000000-0000-0000-0000-0000000000b1'::uuid, 'update'::text, '{"sessions": {"old": 2, "new": 0}}'::jsonb)$$,
  'a firm admin''s sign-out is recorded with the actor and the number of sessions ended');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e007'$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, '{"sessions": {"old": 1, "new": 0}}'::jsonb)$$,
  'the catering admin''s sign-out is recorded; the update blocked by RLS left no entry');
select is_empty(
  $$select 1 from public.settings_audit where table_name = 'employees'
    and row_key = '00000000-0000-0000-0000-00000000e006'$$,
  'a forbidden sign-out leaves no audit entry');

-- QR rotation: who and when; neither the old nor the new token is stored.
select results_eq(
  $$select actor, action, changes from public.settings_audit
    where table_name = 'firms' and row_key = '00000000-0000-0000-0000-00000000f005'$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'update'::text, '{"qr_token": {}}'::jsonb)$$,
  'a QR rotation is recorded with the actor and without the token');

-- ---------------------------------------------------------------------------
-- Maintenance (postgres, no user): the same rules apply; the actor is empty
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
update public.employees set phone_last4 = '3006' where id = '00000000-0000-0000-0000-00000000e006';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e006'), 0,
  'a maintenance change of the last 4 digits also deletes the sessions');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e006'$$,
  $$values (null::uuid, '{"phone_last4": {}}'::jsonb)$$,
  'a maintenance change is audited with an empty actor');

-- Changing the token directly (not through rotate_firm_qr) revokes and is audited the same way.
update public.firms set qr_token = repeat('0', 32) where id = '00000000-0000-0000-0000-00000000f006';
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e013'), 0,
  'any change of the firm''s QR token deletes its sessions');
select results_eq(
  $$select actor, changes from public.settings_audit
    where table_name = 'firms' and row_key = '00000000-0000-0000-0000-00000000f006'$$,
  $$values (null::uuid, '{"qr_token": {}}'::jsonb)$$,
  'a maintenance change of the token is recorded with an empty actor');

-- ---------------------------------------------------------------------------
-- Anonymization (KVKK): sessions deleted, earlier audit entries removed, one anonymization entry kept
-- ---------------------------------------------------------------------------
-- e002 signed in again with the new last 4 digits; its audit history holds the earlier change.
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at)
values (sha256(convert_to(repeat('d', 64), 'UTF8')), '00000000-0000-0000-0000-00000000e002',
        '00000000-0000-0000-0000-00000000f001', now() + interval '1 day');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$select public.anonymize_employee('00000000-0000-0000-0000-00000000e002')$$,
  'the catering admin anonymizes an employee');
reset role;
select is((select count(*)::int from sess where employee_id = '00000000-0000-0000-0000-00000000e002'), 0,
  'anonymization deletes the sessions');
select results_eq(
  $$select actor, action, changes - 'anonymized_at' = '{}'::jsonb,
           changes #> '{anonymized_at,old}' = 'null'::jsonb, changes #> '{anonymized_at,new}' is not null
    from public.settings_audit
    where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e002'$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'update'::text, true, true, true)$$,
  'only one distinct anonymization entry (who, when) remains; the earlier credential entry is removed');
select is((select count(*)::int from public.settings_audit
           where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e001'), 1,
  'other employees'' audit entries are kept');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.anonymize_employee('00000000-0000-0000-0000-00000000e002');
reset role;
select is((select count(*)::int from public.settings_audit
           where table_name = 'employees' and row_key = '00000000-0000-0000-0000-00000000e002'), 1,
  'anonymizing again is a no-op and keeps the anonymization entry');

select * from finish();
rollback;
