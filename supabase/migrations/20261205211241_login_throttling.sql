-- #143 Login and firm-code throttling hardening (retroactive security review #137). Design: ADR 0003, amendment #143.
--
-- Before:
--   - IP throttles bucketed by the exact address, so one IPv6 /64 (what a single subscriber usually gets) gave an
--     unlimited number of buckets;
--   - without cf-connecting-ip the first X-Forwarded-For hop was used, which the client writes;
--   - without any IP the IP check was skipped;
--   - there was no per-firm or global budget, so a distributed attacker was limited only per (firm, last name);
--   - every employee_login attempt (successes and unknown-firm failures too) was stored for 90 days.
--
-- Now:
--   - Client IP: only `cf-connecting-ip` from PostgREST's `request.headers`. Supabase's API sits behind Cloudflare,
--     which sets this header from the TCP connection; X-Forwarded-For starts with whatever the client sent and is
--     never read. IPv4 is bucketed by address, IPv6 by /64. A missing or malformed address is one shared bucket
--     with the firm budget (20N) instead of 4N: no client can reach it on purpose behind Cloudflare, so a tight
--     budget would add no protection and would lock the whole tenant out if the platform ever dropped the header.
--     The nightly purge reports `missing_ip_failures` so a lost header gets noticed.
--   - Failure budgets, N = tenant_settings.login_max_attempts, W = login_lock_minutes:
--       employee_login:  (firm, last name) N per W and 4N per 24 h (unchanged, #142); IP 4N per W (unchanged);
--                        firm 20N per W; global 50N per W.
--       firm_code_login: IP 4N per W (unchanged); global 25N per W.
--     A wrong firm code names no firm, so firm_code_login has no per-firm budget; the firm budget applies on the
--     next step, employee_login, where the firm is known.
--   - employee_login matches the employee (FOR SHARE) before it takes its tenant-wide advisory lock, and takes the
--     lock only when the firm is known, so no login waits behind another login that waits for a row lock, and
--     wrong-link calls (which write nothing) never serialize.
--   - At most five active sessions per employee: a login deletes all but the newest four before adding its own,
--     so successful logins cannot grow app.employee_sessions without bound either.
--   - Storage: employee_login stores only failures against a known firm (successes and unknown firm links are not
--     needed by any budget; the slug + QR token pair is a 122-bit secret). No attempt is stored while a budget refuses
--     it, so the global budgets cap how many rows can be written per window. The nightly purge adds raw attempts
--     older than two days (longer than the longest window) to per-day counts (`app.login_failure_daily`, kept 90
--     days for security review) and deletes them. The unused index login_attempts_ip_idx is dropped.
--   - retry_after is now the time until the bucket actually unlocks (the oldest counted failure leaves the window),
--     not the time until the newest one does.

-- ---------------------------------------------------------------------------
-- Client IP bucket
-- ---------------------------------------------------------------------------

-- Salted sha256 of an IP bucket name, as stored in login_attempts.ip_hash and app.firm_code_attempts.ip_hash.
create function app.ip_bucket_hash(p_bucket text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(c.ip_hash_salt || '|' || p_bucket, 'UTF8')), 'hex') from app.config c where c.id;
$$;

-- The shared bucket of requests without a usable client IP.
create function app.missing_ip_hash()
returns text
language sql
stable
set search_path = ''
as $$
  select app.ip_bucket_hash('unknown');
$$;

revoke execute on function app.ip_bucket_hash(text), app.missing_ip_hash() from public, anon, authenticated;

-- Salted sha256 of the client's IP bucket; never null. Only `cf-connecting-ip` is trusted: Cloudflare, in front of
-- Supabase's API gateway, sets it to the address of the TCP connection (requests from other Cloudflare Workers carry
-- Cloudflare's fixed worker address, one /64). X-Forwarded-For is never read: its first entry is whatever the client
-- sent. X-Real-IP (set by Supabase's gateway, not part of Cloudflare's contract) and CF-Connecting-IPv6 (only set in
-- Cloudflare's Pseudo IPv4 mode) are not read either. Requests without a usable address (local development, a
-- direct connection, a malformed value) share one bucket, so a missing header can never switch the IP budget off.
create or replace function app.request_ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ip inet;
  v_bucket text := 'unknown';
begin
  begin
    v_ip := nullif(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip'), '')::inet;
  exception
    when invalid_text_representation then  -- malformed JSON or address
      v_ip := null;
  end;

  if v_ip is not null then
    v_ip := set_masklen(v_ip, case family(v_ip) when 4 then 32 else 128 end);
    if family(v_ip) = 6 and v_ip << '::ffff:0.0.0.0/96'::inet then
      v_ip := regexp_replace(host(v_ip), '^::ffff:', '')::inet;  -- IPv4-mapped IPv6: bucket as IPv4
    end if;
    v_bucket := case family(v_ip)
      when 4 then host(v_ip)
      else network(set_masklen(v_ip, 64))::text
    end;
  end if;

  return app.ip_bucket_hash(v_bucket);
end;
$$;

-- ---------------------------------------------------------------------------
-- Budget helper
-- ---------------------------------------------------------------------------

-- Seconds until a failure budget unlocks, or null while it is under its limit. p_newest_first holds the bucket's
-- failures inside the window, newest first, at most p_limit of them. Attempts are not stored while a budget refuses
-- them, so the bucket unlocks when the oldest of those p_limit failures leaves the window.
create function app.failure_budget_retry_after(p_newest_first timestamptz[], p_limit integer, p_window interval)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
    when cardinality(p_newest_first) >= p_limit
      then ceil(extract(epoch from p_newest_first[p_limit] + p_window - now()))::integer
  end;
$$;

revoke execute on function app.failure_budget_retry_after(timestamptz[], integer, interval)
  from public, anon, authenticated;

-- Per-firm and global budgets read failures by time. (firm_id, ip_hash, created_at) is read by no query.
create index login_attempts_firm_time_idx on public.login_attempts (firm_id, created_at desc);
create index login_attempts_time_idx on public.login_attempts (created_at desc);
drop index public.login_attempts_ip_idx;

-- ---------------------------------------------------------------------------
-- employee_login
-- ---------------------------------------------------------------------------

-- Unchanged contract: {ok:true, token, ...} | {ok:false, error:'invalid_credentials'} |
-- {ok:false, error:'locked', retry_after:<seconds>}. Keeps the FOR SHARE lock on the matched employee (#142/#144)
-- and the 24-hour long window per (firm, last name) (#142). The match result is used only after every budget passed.
create or replace function public.employee_login(
  p_firm_slug text,
  p_qr_token text,
  p_last_name text,
  p_last4 text,
  p_remember boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings public.tenant_settings;
  v_window interval;
  v_long_window constant interval := interval '24 hours';
  v_max integer;
  v_firm public.firms;
  v_key text := coalesce(public.normalize_name(coalesce(p_last_name, '')), '');
  v_ip text := app.request_ip_hash();
  v_ip_limit integer;
  v_retry integer;
  v_matches uuid[];
  v_employee public.employees;
  v_token text;
  v_expires timestamptz;
begin
  select * into v_settings from public.tenant_settings where id;
  v_window := make_interval(mins => v_settings.login_lock_minutes);
  v_max := v_settings.login_max_attempts;

  select * into v_firm
  from public.firms
  where slug = lower(btrim(coalesce(p_firm_slug, ''))) and qr_token = coalesce(p_qr_token, '');

  -- Match in one query: whether the last name or the 4 digits were wrong is not revealed. A conflict (more than
  -- one match) is also a failure; admins see it in public.employee_login_conflicts.
  -- FOR SHARE holds the matched rows until this login commits, so a concurrent credential or status change
  -- either waits for the new session (and its revocation trigger, #144, then deletes it) or commits first (and
  -- the row is re-checked against its new values here). FOR SHARE cannot be applied to an aggregate, hence the
  -- subquery. The match happens before the tenant-wide lock below, so a login that waits for a row lock (an admin
  -- editing that employee) does not hold up every other login while it waits.
  if v_firm.id is not null and v_firm.is_active and coalesce(p_last4, '') ~ '^[0-9]{4}$' then
    select array_agg(m.id) into v_matches
    from (
      select e.id
      from public.employees e
      where e.firm_id = v_firm.id
        and e.last_name_key = v_key
        and e.phone_last4 = p_last4
        and e.is_active
      for share
    ) m;
  end if;

  -- Serialize logins against a known firm so parallel requests cannot overrun a budget; only they write. A login
  -- holds the lock for a few index lookups, and employees sign in rarely (sessions last 14 hours or 30 days).
  -- No deadlock: no other code takes this lock, and the employee row lock is taken before it.
  if v_firm.id is not null then
    perform pg_advisory_xact_lock(hashtextextended('employee_login', 0));
  end if;

  -- Requests without a client IP share one bucket that nobody can reach on purpose behind Cloudflare; it gets the
  -- firm budget, so a lost header degrades to the shared budgets instead of a tenant-wide lock-out.
  v_ip_limit := case when v_ip = app.missing_ip_hash() then v_max * 20 else v_max * 4 end;

  -- Every budget counts failures only (successes are not stored). greatest() ignores the nulls of budgets that do
  -- not apply or are under their limit.
  v_retry := greatest(
    -- Global: all failures. Each firm contributes at most its own budget, so a lock needs the QR tokens of at least
    -- three firms; IP buckets cost an attacker almost nothing (ADR 0003, amendment #143).
    app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_max * 50
    ), v_max * 50, v_window),
    -- IP bucket, across firms and last names (scanning): 4N (20N for the missing-IP bucket).
    app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where la.ip_hash = v_ip and not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_ip_limit
    ), v_ip_limit, v_window),
    -- Firm, across addresses and last names (distributed guessing): 20N.
    case when v_firm.id is not null then app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where la.firm_id = v_firm.id and not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_max * 20
    ), v_max * 20, v_window) end,
    -- (firm, last name): N per window and 4N per 24 hours. Successes never reset it: every employee with the same
    -- last name shares the key (#142).
    case when v_firm.id is not null and v_key <> '' then app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where la.firm_id = v_firm.id and la.last_name_key = v_key and not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_max
    ), v_max, v_window) end,
    case when v_firm.id is not null and v_key <> '' then app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where la.firm_id = v_firm.id and la.last_name_key = v_key and not la.success
        and la.created_at > now() - v_long_window
      order by la.created_at desc limit v_max * 4
    ), v_max * 4, v_long_window) end
  );

  if v_retry is not null then
    -- Attempts are not recorded while locked; otherwise an attacker could extend the lock forever.
    return jsonb_build_object('ok', false, 'error', 'locked', 'retry_after', v_retry);
  end if;

  if coalesce(cardinality(v_matches), 0) <> 1 then
    -- Only failures against a known firm are stored: no budget needs the others, and storing them would let anyone
    -- fill the table without knowing a firm's QR token.
    if v_firm.id is not null then
      insert into public.login_attempts (firm_id, last_name_key, ip_hash, success)
      values (v_firm.id, nullif(v_key, ''), v_ip, false);
    end if;
    return jsonb_build_object('ok', false, 'error', 'invalid_credentials');
  end if;

  select * into v_employee from public.employees where id = v_matches[1];

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires := now() + case when p_remember then interval '30 days' else interval '14 hours' end;

  -- At most five active sessions per employee: expired ones and all but the newest four go before this one is added.
  delete from app.employee_sessions s
  where s.employee_id = v_employee.id
    and (s.expires_at < now() or s.token_hash not in (
      select k.token_hash from app.employee_sessions k
      where k.employee_id = v_employee.id and k.expires_at >= now()
      order by k.created_at desc, k.token_hash
      limit 4
    ));
  insert into app.employee_sessions (token_hash, employee_id, firm_id, expires_at)
  values (sha256(convert_to(v_token, 'UTF8')), v_employee.id, v_firm.id, v_expires);

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'expires_at', v_expires,
    'employee', jsonb_build_object(
      'id', v_employee.id, 'first_name', v_employee.first_name, 'last_name', v_employee.last_name
    ),
    'firm', jsonb_build_object(
      'id', v_firm.id, 'name', v_firm.name, 'slug', v_firm.slug, 'logo_path', v_firm.logo_path
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- firm_code_login
-- ---------------------------------------------------------------------------

-- Unchanged contract: {ok:true, slug, qr_token} | {ok:false, error:'invalid'} |
-- {ok:false, error:'inactive', firm:{name}} | {ok:false, error:'locked', retry_after}.
-- The code has 30 bits, so the global budget bounds a distributed scan: 25N failures per window (125 per 15 minutes
-- at the defaults) find one of 50 firms' codes about once in five years. Anyone can trip it with about 125 requests
-- per window from cheap addresses; it disables only the code path, and scanning the QR code still works.
create or replace function public.firm_code_login(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := app.normalize_firm_code(p_code);
  v_ip text := app.request_ip_hash();
  v_settings public.tenant_settings;
  v_window interval;
  v_max integer;
  v_ip_limit integer;
  v_retry integer;
  v_firm public.firms;
begin
  select * into v_settings from public.tenant_settings where id;
  v_window := make_interval(mins => v_settings.login_lock_minutes);
  v_max := v_settings.login_max_attempts;

  -- Serialize lookups so parallel requests cannot overrun a budget.
  perform pg_advisory_xact_lock(hashtextextended('firm_code_login', 0));

  -- The missing-IP bucket gets 20N, as in employee_login.
  v_ip_limit := case when v_ip = app.missing_ip_hash() then v_max * 20 else v_max * 4 end;

  v_retry := greatest(
    app.failure_budget_retry_after(array(
      select fa.created_at from app.firm_code_attempts fa
      where fa.created_at > now() - v_window
      order by fa.created_at desc limit v_max * 25
    ), v_max * 25, v_window),
    app.failure_budget_retry_after(array(
      select fa.created_at from app.firm_code_attempts fa
      where fa.ip_hash = v_ip and fa.created_at > now() - v_window
      order by fa.created_at desc limit v_ip_limit
    ), v_ip_limit, v_window)
  );
  if v_retry is not null then
    -- Attempts are not recorded while locked; otherwise the lock could be extended forever.
    return jsonb_build_object('ok', false, 'error', 'locked', 'retry_after', v_retry);
  end if;

  if v_code is not null then
    select * into v_firm from public.firms where short_code = v_code;
  end if;

  if v_firm.id is null then
    insert into app.firm_code_attempts (ip_hash) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if not v_firm.is_active then
    return jsonb_build_object('ok', false, 'error', 'inactive', 'firm', jsonb_build_object('name', v_firm.name));
  end if;
  return jsonb_build_object('ok', true, 'slug', v_firm.slug, 'qr_token', v_firm.qr_token);
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: daily counts and the nightly purge
-- ---------------------------------------------------------------------------

-- Failures per tenant-local day, for security review after the raw attempts are gone. No personal data: a firm id
-- (null for firm codes, which name no firm) and a count.
create table app.login_failure_daily (
  day date not null,
  source text not null check (source in ('employee_login', 'firm_code_login')),
  firm_id uuid references public.firms (id) on delete cascade,
  failures integer not null check (failures > 0),
  constraint login_failure_daily_key unique nulls not distinct (day, source, firm_id)
);
alter table app.login_failure_daily enable row level security;
revoke all on app.login_failure_daily from public, anon, authenticated;

comment on table app.login_failure_daily is
  'Login and firm code failures per tenant-local day (#143), rolled up from the raw attempts by app.purge_old_data; kept 90 days.';

-- Redefined from 20261205203603_selection_basis_changes.sql; the session, selection, notice and day-lock lines are
-- unchanged. Raw attempts are kept two days, longer than the longest window (24 hours; login_lock_minutes is at most
-- 1440), then counted per day and deleted. Successes left over from before #143 are deleted without being counted.
-- missing_ip_failures counts the failures of the last 24 hours without a client IP: more than a handful means
-- cf-connecting-ip no longer reaches the database (the result is visible in cron.job_run_details).
create or replace function app.purge_old_data()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempts bigint;
  v_code_attempts bigint;
  v_missing_ip bigint;
  v_sessions bigint;
  v_selections bigint;
  v_notices bigint;
  v_months smallint;
  v_timezone text;
begin
  select selection_retention_months, timezone into v_months, v_timezone from public.tenant_settings where id;

  select (select count(*) from public.login_attempts
          where ip_hash = app.missing_ip_hash() and not success and created_at > now() - interval '24 hours')
       + (select count(*) from app.firm_code_attempts
          where ip_hash = app.missing_ip_hash() and created_at > now() - interval '24 hours')
    into v_missing_ip;

  with gone as (
    delete from public.login_attempts where created_at < now() - interval '2 days'
    returning firm_id, success, created_at
  ), counted as (
    insert into app.login_failure_daily as d (day, source, firm_id, failures)
    select (g.created_at at time zone v_timezone)::date, 'employee_login', g.firm_id, count(*)
    from gone g
    where not g.success
    group by 1, 3
    on conflict (day, source, firm_id) do update set failures = d.failures + excluded.failures
  )
  select count(*) into v_attempts from gone;

  with gone as (
    delete from app.firm_code_attempts where created_at < now() - interval '2 days'
    returning created_at
  ), counted as (
    insert into app.login_failure_daily as d (day, source, firm_id, failures)
    select (g.created_at at time zone v_timezone)::date, 'firm_code_login', null, count(*)
    from gone g
    group by 1
    on conflict (day, source, firm_id) do update set failures = d.failures + excluded.failures
  )
  select count(*) into v_code_attempts from gone;

  delete from app.login_failure_daily where day < app.tenant_today() - 90;

  delete from app.employee_sessions where expires_at < now() - interval '1 day';
  get diagnostics v_sessions = row_count;

  delete from public.selections
  where day < app.tenant_today() - make_interval(months => v_months);
  get diagnostics v_selections = row_count;

  delete from app.selection_notices where day < app.tenant_today();
  get diagnostics v_notices = row_count;

  delete from app.service_day_locks where day < app.tenant_today();

  return jsonb_build_object(
    'login_attempts', v_attempts, 'firm_code_attempts', v_code_attempts, 'missing_ip_failures', v_missing_ip,
    'employee_sessions', v_sessions, 'selections', v_selections, 'selection_notices', v_notices
  );
end;
$$;
