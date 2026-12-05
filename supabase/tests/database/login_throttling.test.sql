-- #143 Login and firm-code throttling: IP buckets (IPv6 by /64, IPv4 by address, no client-controlled fallback,
-- one shared bucket without an IP), per-firm and global failure budgets, bounded attempt storage and its nightly
-- roll-up, and the cap on active sessions per employee. Budgets with login_max_attempts = 5 and
-- login_lock_minutes = 15 (failures per 15-minute window):
--   employee_login:  last name 5 (and 20 per 24 hours), IP 20 (100 for the shared missing-IP bucket), firm 100,
--                    global 250
--   firm_code_login: IP 20 (100 for the missing-IP bucket), global 125
-- retry_after is the time until the oldest counted failure leaves the window, so fixtures spread the counted
-- failures in time: the old rule (newest failure + window) gives a different value.
-- Windows are relative to now(), so fixtures are placed relative to now() as well.
-- Run with `npx supabase test db` (CI: #9).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

update public.tenant_settings set login_max_attempts = 5, login_lock_minutes = 15 where id;

insert into public.packages (id, name_i18n) values ('00000000-0000-0000-0000-00000000a143', '{"tr":"Standart"}');
insert into public.firms (id, name, slug, package_id, quota, qr_token, short_code, is_active) values
  ('00000000-0000-0000-0000-00000000f431', 'Throttle A', 'test-throttle-a', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-a', 'T143A0', true),
  ('00000000-0000-0000-0000-00000000f432', 'Throttle B', 'test-throttle-b', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-b', 'T143B0', true),
  ('00000000-0000-0000-0000-00000000f433', 'Throttle C', 'test-throttle-c', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-c', 'T143C0', true),
  ('00000000-0000-0000-0000-00000000f434', 'Throttle D', 'test-throttle-d', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-d', 'T143D0', true),
  ('00000000-0000-0000-0000-00000000f435', 'Throttle E', 'test-throttle-e', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-e', 'T143E0', true),
  ('00000000-0000-0000-0000-00000000f436', 'Throttle F', 'test-throttle-f', '00000000-0000-0000-0000-00000000a143',
   10, 'qr-test-throttle-f', 'T143F0', true);
insert into public.employees (id, firm_id, first_name, last_name, phone_last4, is_active) values
  ('00000000-0000-0000-0000-00000000e431', '00000000-0000-0000-0000-00000000f431', 'Kim', 'Known', '1234', true);

-- Request headers as PostgREST passes them (`request.headers`, a JSON object); null means no headers at all.
create function pg_temp.ip(p_address text) returns text
language sql as $$ select json_build_object('cf-connecting-ip', p_address)::text $$;

create function pg_temp.ip_hash(p_headers text) returns text
language plpgsql as $$
begin
  perform set_config('request.headers', coalesce(p_headers, ''), true);
  return app.request_ip_hash();
end;
$$;

-- Logs in to a test firm with its QR token; returns the error code or 'ok'.
create function pg_temp.login(p_firm text, p_last_name text, p_last4 text, p_headers text) returns text
language plpgsql as $$
begin
  perform set_config('request.headers', coalesce(p_headers, ''), true);
  return coalesce(public.employee_login(p_firm, 'qr-' || p_firm, p_last_name, p_last4) ->> 'error', 'ok');
end;
$$;

create function pg_temp.code(p_code text, p_headers text) returns jsonb
language plpgsql as $$
begin
  perform set_config('request.headers', coalesce(p_headers, ''), true);
  return public.firm_code_login(p_code);
end;
$$;

-- ---------------------------------------------------------------------------
-- IP buckets
-- ---------------------------------------------------------------------------
select is(pg_temp.ip_hash(pg_temp.ip('2001:db8:1:2::1')), pg_temp.ip_hash(pg_temp.ip('2001:db8:1:2:ffff:ffff:ffff:fffe')),
  'IPv6 addresses in the same /64 share a bucket');
select isnt(pg_temp.ip_hash(pg_temp.ip('2001:db8:1:2::1')), pg_temp.ip_hash(pg_temp.ip('2001:db8:1:3::1')),
  'IPv6 addresses in different /64s have different buckets');
select isnt(pg_temp.ip_hash(pg_temp.ip('203.0.113.7')), pg_temp.ip_hash(pg_temp.ip('203.0.113.8')),
  'IPv4 addresses are bucketed by the full address');
select is(pg_temp.ip_hash(pg_temp.ip('::ffff:203.0.113.7')), pg_temp.ip_hash(pg_temp.ip('203.0.113.7')),
  'an IPv4-mapped IPv6 address is bucketed as its IPv4 address');
select is(pg_temp.ip_hash('{"x-forwarded-for":"198.51.100.1"}'), pg_temp.ip_hash(null),
  'X-Forwarded-For alone is ignored: the request falls into the missing-IP bucket');
select is(
  pg_temp.ip_hash('{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"198.51.100.1, 203.0.113.7"}'),
  pg_temp.ip_hash(pg_temp.ip('203.0.113.7')),
  'X-Forwarded-For never changes the bucket of a request that has cf-connecting-ip');
select is(pg_temp.ip_hash('{"cf-connecting-ipv6":"2001:db8::1","x-real-ip":"198.51.100.2"}'), pg_temp.ip_hash(null),
  'other client-settable address headers are ignored');
select ok(
  pg_temp.ip_hash(pg_temp.ip('not-an-ip')) = pg_temp.ip_hash(null)
    and pg_temp.ip_hash('{not json') = pg_temp.ip_hash(null)
    and pg_temp.ip_hash('{}') = pg_temp.ip_hash(null),
  'a malformed address, malformed headers and no headers all fall into the missing-IP bucket');
select ok(pg_temp.ip_hash(null) ~ '^[0-9a-f]{64}$' and pg_temp.ip_hash(pg_temp.ip('203.0.113.7')) ~ '^[0-9a-f]{64}$',
  'every bucket, including the missing-IP one, is a non-null salted hash');

-- ---------------------------------------------------------------------------
-- employee_login: what is recorded
-- ---------------------------------------------------------------------------
-- Five live sessions of the employee, created one to five days ago.
insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at, created_at)
select sha256(convert_to('fixture-session-' || g, 'UTF8')), '00000000-0000-0000-0000-00000000e431',
       '00000000-0000-0000-0000-00000000f431', now() + interval '20 days', now() - make_interval(days => g)
from generate_series(1, 5) g;

set local role anon;
select is(
  (select coalesce(public.employee_login('test-throttle-a', 'wrong-qr', 'Known', '1234') ->> 'error', 'ok')
   from (select set_config('request.headers', pg_temp.ip('192.0.2.50'), true)) h),
  'invalid_credentials', 'a wrong firm link fails');
reset role;
select ok(not exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()),
  'a wrong firm link takes no tenant-wide lock (it writes nothing)');
set local role anon;
select is(pg_temp.login('test-throttle-a', 'Known', '1234', pg_temp.ip('192.0.2.50')), 'ok', 'a correct login succeeds');
reset role;
select ok(exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()),
  'a login against a known firm serializes on the tenant-wide lock');
select results_eq(
  $$select count(*)::int, min(created_at) > now() - interval '5 days'
    from app.employee_sessions where employee_id = '00000000-0000-0000-0000-00000000e431'$$,
  $$values (5, true)$$,
  'a login keeps at most five active sessions per employee: the oldest is deleted');
select is(
  (select count(*)::int from public.login_attempts where ip_hash = pg_temp.ip_hash(pg_temp.ip('192.0.2.50'))), 0,
  'neither a wrong firm link nor a successful login is stored (only failures against a known firm count)');

-- ---------------------------------------------------------------------------
-- employee_login: IP budget
-- ---------------------------------------------------------------------------
set local role anon;
select is(
  (select count(*)::int from generate_series(1, 20) g
   where pg_temp.login('test-throttle-a', 'Rotate' || g, '0000', pg_temp.ip('2001:db8:a::' || to_hex(g))) = 'invalid_credentials'),
  20, 'IP budget: 20 failures from addresses in one /64 are recorded');
select is(pg_temp.login('test-throttle-a', 'Rotate21', '0000', pg_temp.ip('2001:db8:a::ffff')), 'locked',
  'IP budget: rotating addresses inside one IPv6 /64 does not escape it');
select is(pg_temp.login('test-throttle-a', 'Rotate22', '0000', pg_temp.ip('2001:db8:b::1')), 'invalid_credentials',
  'IP budget: another /64 has its own');

select is(
  (select count(*)::int from generate_series(1, 21) g
   where pg_temp.login('test-throttle-a', 'Spoof' || g, '0000',
                       json_build_object('x-forwarded-for', '198.51.100.' || g)::text) = 'invalid_credentials'),
  21, 'missing IP: the shared bucket has the firm budget, so 21 failures without cf-connecting-ip are recorded');
reset role;
-- Top up the missing-IP bucket to 99 failures on firm F, which stays under its firm budget.
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
select '00000000-0000-0000-0000-00000000f436', 'MISSING' || g, pg_temp.ip_hash(null), false, now() - interval '1 minute'
from generate_series(1, 99 - (select count(*)::int from public.login_attempts
                              where ip_hash = pg_temp.ip_hash(null) and created_at > now() - interval '15 minutes')) g;
set local role anon;
select is(pg_temp.login('test-throttle-a', 'Spoof22', '0000', '{"x-forwarded-for":"198.51.100.22"}'),
  'invalid_credentials', 'missing IP: the 100th failure in the shared bucket is recorded');
select is(pg_temp.login('test-throttle-c', 'Spoof23', '0000', '{"x-forwarded-for":"198.51.100.23"}'), 'locked',
  'missing IP: then requests without cf-connecting-ip are locked; X-Forwarded-For cannot open new buckets');

-- ---------------------------------------------------------------------------
-- employee_login: firm budget
-- ---------------------------------------------------------------------------
reset role;
-- 99 failures inside the window from different addresses and last names (the oldest 10 minutes ago, the others
-- 1 minute ago), and 50 older ones that must not count.
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
select '00000000-0000-0000-0000-00000000f432', 'FIXTURE' || g, 'fixture-ip-' || g, false,
       case when g = 1 then now() - interval '10 minutes'
            when g <= 99 then now() - interval '1 minute'
            else now() - interval '16 minutes' end
from generate_series(1, 149) g;
set local role anon;
select is(pg_temp.login('test-throttle-b', 'Fresh1', '0000', pg_temp.ip('198.51.100.10')), 'invalid_credentials',
  'firm budget: the 100th failure in the window is recorded (older failures do not count)');
select is(pg_temp.login('test-throttle-b', 'Fresh2', '0000', pg_temp.ip('198.51.100.11')), 'locked',
  'firm budget: then the firm is locked for every address and last name');
select is(
  (select (public.employee_login('test-throttle-b', 'qr-test-throttle-b', 'Fresh3', '0000') ->> 'retry_after')::int
   from (select set_config('request.headers', pg_temp.ip('198.51.100.12'), true)) h),
  5 * 60, 'firm budget: retry_after is when the oldest counted failure (10 minutes old) leaves the window');
select is(pg_temp.login('test-throttle-c', 'Fresh4', '0000', pg_temp.ip('198.51.100.13')), 'invalid_credentials',
  'firm budget: other firms are not affected');

-- (firm, last name) long window: 20 failures in 24 hours, the oldest 20 hours ago.
reset role;
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
select '00000000-0000-0000-0000-00000000f433', public.normalize_name('Longkey'), 'fixture-long-' || g, false,
       case when g = 1 then now() - interval '20 hours' else now() - interval '2 hours' end
from generate_series(1, 20) g;
set local role anon;
select is(
  (select (public.employee_login('test-throttle-c', 'qr-test-throttle-c', 'Longkey', '0000') ->> 'retry_after')::int
   from (select set_config('request.headers', pg_temp.ip('198.51.100.17'), true)) h),
  4 * 60 * 60, 'last name long window: retry_after is when the oldest of its 20 failures leaves the 24 hours');

-- ---------------------------------------------------------------------------
-- employee_login: global budget
-- ---------------------------------------------------------------------------
reset role;
-- Top up to 249 failures in the window, spread over firms C and D so that neither reaches its firm budget.
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at)
select case when g % 2 = 0 then '00000000-0000-0000-0000-00000000f433'::uuid else '00000000-0000-0000-0000-00000000f434'::uuid end,
       'TOPUP' || g, 'fixture-topup-' || g, false, now() - interval '1 minute'
from generate_series(1, 249 - (select count(*)::int from public.login_attempts
                               where not success and created_at > now() - interval '15 minutes')) g;
set local role anon;
select is(pg_temp.login('test-throttle-e', 'Fresh5', '0000', pg_temp.ip('198.51.100.14')), 'invalid_credentials',
  'global budget: the 250th failure across firms is recorded');
select is(pg_temp.login('test-throttle-e', 'Fresh6', '0000', pg_temp.ip('198.51.100.15')), 'locked',
  'global budget: then logins are locked for every firm');
select is(pg_temp.login('test-throttle-a', 'Known', '1234', pg_temp.ip('198.51.100.16')), 'locked',
  'global budget: even correct credentials are refused');
reset role;
select is(
  (select count(*)::int from public.login_attempts
   where firm_id = '00000000-0000-0000-0000-00000000f435' and created_at = now()), 1,
  'attempts refused by a budget are not recorded');

-- ---------------------------------------------------------------------------
-- firm_code_login: IP and global budgets
-- ---------------------------------------------------------------------------
set local role anon;
select is(
  (select count(*)::int from generate_series(1, 20) g
   where pg_temp.code('ZZZZZZ', pg_temp.ip('2001:db8:c::' || to_hex(g))) ->> 'error' = 'invalid'),
  20, 'firm code IP budget: 20 failures from addresses in one /64 are recorded');
select is(pg_temp.code('T143A0', pg_temp.ip('2001:db8:c::ffff')) ->> 'error', 'locked',
  'firm code IP budget: rotating addresses inside one /64 does not escape it, even with a valid code');
select is(pg_temp.code('T143A0', pg_temp.ip('2001:db8:d::1')) ->> 'slug', 'test-throttle-a',
  'firm code IP budget: another /64 has its own');
select is(
  (select count(*)::int from generate_series(1, 21) g
   where pg_temp.code('ZZZZZZ', json_build_object('x-forwarded-for', '198.51.100.' || g)::text) ->> 'error' = 'invalid'),
  21, 'firm code missing IP: the shared bucket has a larger budget, so 21 failures are recorded');
reset role;
insert into app.firm_code_attempts (ip_hash, created_at)
select pg_temp.ip_hash(null), now() - interval '1 minute'
from generate_series(1, 99 - (select count(*)::int from app.firm_code_attempts
                              where ip_hash = pg_temp.ip_hash(null) and created_at > now() - interval '15 minutes')) g;
set local role anon;
select is(pg_temp.code('ZZZZZZ', '{"x-forwarded-for":"198.51.100.22"}') ->> 'error', 'invalid',
  'firm code missing IP: the 100th failure in the shared bucket is recorded');
select is(pg_temp.code('T143A0', '{"x-forwarded-for":"198.51.100.23"}') ->> 'error', 'locked',
  'firm code missing IP: then requests without cf-connecting-ip are locked, even with a valid code');

reset role;
-- Top up to 124 failures in the window from different addresses (one of them 10 minutes old, the oldest counted),
-- plus 30 older ones that must not count.
insert into app.firm_code_attempts (ip_hash, created_at)
select 'fixture-code-ip-' || g, case when g = 1 then now() - interval '10 minutes' else now() - interval '1 minute' end
from generate_series(1, 124 - (select count(*)::int from app.firm_code_attempts
                               where created_at > now() - interval '15 minutes')) g;
insert into app.firm_code_attempts (ip_hash, created_at)
select 'fixture-code-old-' || g, now() - interval '16 minutes' from generate_series(1, 30) g;
set local role anon;
select is(pg_temp.code('ZZZZZZ', pg_temp.ip('198.51.100.30')) ->> 'error', 'invalid',
  'firm code global budget: the 125th failure in the window is recorded (older failures do not count)');
select is(pg_temp.code('T143A0', pg_temp.ip('198.51.100.31')) ->> 'error', 'locked',
  'firm code global budget: then every address is refused, even with a valid code');
select is((pg_temp.code('T143A0', pg_temp.ip('198.51.100.32')) ->> 'retry_after')::int, 5 * 60,
  'firm code global budget: retry_after is when the oldest counted failure (10 minutes old) leaves the window');
reset role;
select is((select count(*)::int from app.firm_code_attempts where created_at = now()), 43,
  'firm code: only the recorded failures were stored (refused and valid codes are not)');

-- ---------------------------------------------------------------------------
-- Storage: nightly roll-up and purge
-- ---------------------------------------------------------------------------
create temp table d as
select ((now() - interval '5 days') at time zone (select timezone from public.tenant_settings where id))::date as day5,
       app.tenant_today() as today;

delete from public.login_attempts where firm_id = '00000000-0000-0000-0000-00000000f431';
insert into public.login_attempts (firm_id, last_name_key, ip_hash, success, created_at) values
  ('00000000-0000-0000-0000-00000000f431', 'OLD', 'fixture-ip', false, now() - interval '5 days'),
  ('00000000-0000-0000-0000-00000000f431', 'OLD', 'fixture-ip', false, now() - interval '5 days'),
  ('00000000-0000-0000-0000-00000000f431', 'OLD', 'fixture-ip', false, now() - interval '5 days'),
  ('00000000-0000-0000-0000-00000000f431', 'OLD', 'fixture-ip', true, now() - interval '5 days'),
  ('00000000-0000-0000-0000-00000000f431', 'RECENT', 'fixture-ip', false, now() - interval '30 hours');
insert into app.firm_code_attempts (ip_hash, created_at) values
  ('fixture-code-ip', now() - interval '5 days'),
  ('fixture-code-ip', now() - interval '5 days'),
  ('fixture-code-recent', now() - interval '30 hours');
delete from app.login_failure_daily where source = 'firm_code_login' and day = (select day5 from d);
insert into app.login_failure_daily (day, source, firm_id, failures) values
  ((select day5 from d), 'employee_login', '00000000-0000-0000-0000-00000000f431', 4),
  ((select today - 89 from d), 'employee_login', '00000000-0000-0000-0000-00000000f431', 2),
  ((select today - 91 from d), 'employee_login', '00000000-0000-0000-0000-00000000f431', 9);

create temp table missing as
select (select count(*) from public.login_attempts
        where ip_hash = pg_temp.ip_hash(null) and created_at > now() - interval '24 hours')
     + (select count(*) from app.firm_code_attempts
        where ip_hash = pg_temp.ip_hash(null) and created_at > now() - interval '24 hours') as n;

create temp table p as select app.purge_old_data() as v;

select results_eq(
  $$select day, failures from app.login_failure_daily
    where source = 'employee_login' and firm_id = '00000000-0000-0000-0000-00000000f431' order by day$$,
  $$select today - 89, 2 from d union all select day5, 7 from d$$,
  'purge adds old login failures to the per-firm daily count (successes are not counted) and keeps it 90 days');
select is(
  (select array_agg(last_name_key order by last_name_key) from public.login_attempts
   where firm_id = '00000000-0000-0000-0000-00000000f431'),
  array['RECENT'],
  'purge deletes stored login attempts older than two days and keeps those the 24-hour window needs');
select is(
  (select failures from app.login_failure_daily
   where source = 'firm_code_login' and firm_id is null and day = (select day5 from d)),
  2, 'purge adds old firm code failures to the daily count');
select ok(
  not exists (select 1 from app.firm_code_attempts where created_at < now() - interval '2 days')
    and exists (select 1 from app.firm_code_attempts where ip_hash = 'fixture-code-recent'),
  'purge deletes firm code attempts older than two days and keeps recent ones');
select ok((select (v ->> 'login_attempts')::int >= 4 and (v ->> 'firm_code_attempts')::int >= 2 from p),
  'purge reports the deleted attempts');
select ok((select (v ->> 'missing_ip_failures')::int = n and n > 0 from p, missing),
  'purge reports the failures of the last 24 hours without a client IP, so a lost header gets noticed');

set local role anon;
select throws_ok('select * from app.login_failure_daily', '42501', null, 'anon cannot read the daily failure counts');
reset role;

select * from finish();
rollback;
