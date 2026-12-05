-- #142 Employee login lockout per (firm, last name) must not be reset by a successful login.
-- All employees with the same last name share the lock key, so a success by one of them must not clear
-- the failures recorded while someone guessed another one's last 4 digits.
-- Run with `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

update public.tenant_settings set login_max_attempts = 5, login_lock_minutes = 15 where id;

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a142', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, qr_token, is_active) values
  ('00000000-0000-0000-0000-00000000f142', 'Lockout Test Firm', 'test-lockout', '00000000-0000-0000-0000-00000000a142',
   10, 'a142a142a142a142a142a142a142a142', true);
-- Two colleagues with the same last name: the "attacker" knows only their own last 4 digits.
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e141', '00000000-0000-0000-0000-00000000f142', 'Ali', 'Lockwood', '1111', true),
  ('00000000-0000-0000-0000-00000000e142', '00000000-0000-0000-0000-00000000f142', 'Ayla', 'Lockwood', '2222', true),
  ('00000000-0000-0000-0000-00000000e143', '00000000-0000-0000-0000-00000000f142', 'Bora', 'Longfield', '3333', true);

create function pg_temp.try_login(p_last_name text, p_last4 text) returns text
language sql as $$
  select coalesce(
    public.employee_login('test-lockout', 'a142a142a142a142a142a142a142a142', p_last_name, p_last4) ->> 'error',
    'ok'
  );
$$;

set local role anon;

-- Four wrong guesses at the colleague, then the attacker's own successful login, then one more guess.
select pg_temp.try_login('Lockwood', g::text) from generate_series(9000, 9003) g;
select is(pg_temp.try_login('Lockwood', '1111'), 'ok', 'the attacker can still log in as themselves');
select is(pg_temp.try_login('Lockwood', '9004'), 'invalid_credentials', 'fifth failure is recorded');
select is(pg_temp.try_login('Lockwood', '2222'), 'locked',
  'a success in between does not reset the lock: the key is locked after 5 failures');
select is(pg_temp.try_login('Lockwood', '1111'), 'locked', 'the lock applies to every employee with that last name');
select is(pg_temp.try_login('Longfield', '3333'), 'ok', 'other last names in the firm are not affected');

-- Long window: many failures spread beyond the short window still lock the key for 24 hours.
reset role;
delete from public.login_attempts where firm_id = '00000000-0000-0000-0000-00000000f142';
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
select '00000000-0000-0000-0000-00000000f142', public.normalize_name('Longfield'), null, false,
       now() - make_interval(hours => 1 + g / 4)
from generate_series(1, 19) g;
set local role anon;
select is(pg_temp.try_login('Longfield', '3333'), 'ok', '19 failures in 24 hours (outside the short window): not locked');

reset role;
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
values ('00000000-0000-0000-0000-00000000f142', public.normalize_name('Longfield'), null, false, now() - interval '2 hours');
set local role anon;
select is(pg_temp.try_login('Longfield', '3333'), 'locked', '20 failures in 24 hours lock the key');
select ok(
  (public.employee_login('test-lockout', 'a142a142a142a142a142a142a142a142', 'Longfield', '3333') ->> 'retry_after')::int
    > 15 * 60,
  'the long lock lasts longer than the short window');

reset role;
select is(
  (select count(*)::int from public.login_attempts
   where firm_id = '00000000-0000-0000-0000-00000000f142' and not success and created_at = now()),
  0, 'attempts made while locked are not recorded');

select * from finish();
rollback;
