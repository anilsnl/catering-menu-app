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
--     never read. IPv4 is bucketed by address, IPv6 by /64. A missing or malformed address is one shared bucket.
--   - Failure budgets, N = tenant_settings.login_max_attempts, W = login_lock_minutes:
--       employee_login:  (firm, last name) N per W and 4N per 24 h (unchanged, #142); IP 4N per W (unchanged);
--                        firm 20N per W; global 50N per W.
--       firm_code_login: IP 4N per W (unchanged); global 25N per W.
--     A wrong firm code names no firm, so firm_code_login has no per-firm budget; the firm budget applies on the
--     next step, employee_login, where the firm is known.
--   - Storage: employee_login stores only failures against a known firm (successes and unknown firm links are not
--     needed by any budget; the slug + QR token pair is a 122-bit secret). No attempt is stored while a budget refuses
--     it, so the global budgets cap how many rows can be written per window. The nightly purge adds raw attempts
--     older than two days (longer than the longest window) to per-day counts (`app.login_failure_daily`, kept 90
--     days for security review) and deletes them.
--   - retry_after is now the time until the bucket actually unlocks (the oldest counted failure leaves the window),
--     not the time until the newest one does.

-- ---------------------------------------------------------------------------
-- Client IP bucket
-- ---------------------------------------------------------------------------

-- Salted sha256 of the client's IP bucket; never null. Only `cf-connecting-ip` is trusted: Cloudflare, in front of
-- Supabase's API gateway, overwrites it with the address of the TCP connection (requests from other Cloudflare
-- Workers carry Cloudflare's fixed worker address, one /64). X-Forwarded-For, X-Real-IP and CF-Connecting-IPv6 can be
-- written by the client and are ignored. Requests without a usable address (local development, a direct connection,
-- a malformed value) share one bucket, so a missing header can never switch the IP budget off.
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

  return encode(sha256(convert_to((select ip_hash_salt from app.config where id) || '|' || v_bucket, 'UTF8')), 'hex');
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

-- Per-firm and global budgets read failures by time.
create index login_attempts_firm_time_idx on public.login_attempts (firm_id, created_at desc);
create index login_attempts_time_idx on public.login_attempts (created_at desc);

-- ---------------------------------------------------------------------------
-- employee_login
-- ---------------------------------------------------------------------------

-- Unchanged contract: {ok:true, token, ...} | {ok:false, error:'invalid_credentials'} |
-- {ok:false, error:'locked', retry_after:<seconds>}. Keeps the FOR SHARE lock on the matched employee (#142/#144)
-- and the 24-hour long window per (firm, last name) (#142).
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

  -- Serialize logins tenant-wide so parallel requests cannot overrun any budget. A login holds the lock for a few
  -- index lookups, and employees sign in rarely (sessions last 14 hours or 30 days).
  perform pg_advisory_xact_lock(hashtextextended('employee_login', 0));

  -- Every budget counts failures only (successes are not stored). greatest() ignores the nulls of budgets that do
  -- not apply or are under their limit.
  v_retry := greatest(
    -- Global: all failures. Each firm contributes at most its own budget, so a lock needs failures against at least
    -- three firms (with valid QR tokens) from at least 13 IP buckets.
    app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_max * 50
    ), v_max * 50, v_window),
    -- IP bucket, across firms and last names (scanning): 4N.
    app.failure_budget_retry_after(array(
      select la.created_at from public.login_attempts la
      where la.ip_hash = v_ip and not la.success and la.created_at > now() - v_window
      order by la.created_at desc limit v_max * 4
    ), v_max * 4, v_window),
    -- Firm, across addresses and last names (distributed guessing): 20N, i.e. at least five IP buckets.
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

  -- Match in one query: whether the last name or the 4 digits were wrong is not revealed. A conflict (more than
  -- one match) is also a failure; admins see it in public.employee_login_conflicts.
  -- FOR SHARE holds the matched rows until this login commits, so a concurrent credential or status change
  -- either waits for the new session (and its revocation trigger, #144, then deletes it) or commits first (and
  -- the row is re-checked against its new values here). FOR SHARE cannot be applied to an aggregate, hence the
  -- subquery.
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

  delete from app.employee_sessions where employee_id = v_employee.id and expires_at < now();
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
-- at the defaults) find one of 50 firms' codes about once in five years. Tripping it needs at least seven IP buckets
-- and only disables the code path for one window; scanning the QR code still works.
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
  v_retry integer;
  v_firm public.firms;
begin
  select * into v_settings from public.tenant_settings where id;
  v_window := make_interval(mins => v_settings.login_lock_minutes);
  v_max := v_settings.login_max_attempts;

  -- Serialize lookups so parallel requests cannot overrun a budget.
  perform pg_advisory_xact_lock(hashtextextended('firm_code_login', 0));

  v_retry := greatest(
    app.failure_budget_retry_after(array(
      select fa.created_at from app.firm_code_attempts fa
      where fa.created_at > now() - v_window
      order by fa.created_at desc limit v_max * 25
    ), v_max * 25, v_window),
    app.failure_budget_retry_after(array(
      select fa.created_at from app.firm_code_attempts fa
      where fa.ip_hash = v_ip and fa.created_at > now() - v_window
      order by fa.created_at desc limit v_max * 4
    ), v_max * 4, v_window)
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
  v_sessions bigint;
  v_selections bigint;
  v_notices bigint;
  v_months smallint;
  v_timezone text;
begin
  select selection_retention_months, timezone into v_months, v_timezone from public.tenant_settings where id;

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
    'login_attempts', v_attempts, 'firm_code_attempts', v_code_attempts, 'employee_sessions', v_sessions,
    'selections', v_selections, 'selection_notices', v_notices
  );
end;
$$;
