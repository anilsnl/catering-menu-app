-- #142 Employee login lockout must not be reset by a successful login (retroactive security review #137).
--
-- Before: the (firm, last name) lock counted only the failures since the last successful login for that key.
-- Every employee with the same last name shares the key, so an employee could alternate guesses at a
-- same-surname colleague's last 4 digits with logins of their own and never be locked out.
-- Now: failures are counted in the window regardless of successes, and a second, long window applies
-- (4x the attempt limit within 24 hours locks the key for up to 24 hours). The trade-off documented in
-- ADR 0003 stays: a lock affects every employee with that last name in the firm until it expires.
--
-- Also (review of #144, CWE-367): the matched employee row is locked FOR SHARE until the login commits.
-- Without the lock, a login that read the old credentials could commit its session after an admin's change
-- had already run the session revocation trigger (#144), so the session survived. Two-connection reproduction
-- (an employee e with last name Kaya and last 4 1001 in firm test-aksoy, QR qr-aksoy; #144 applied):
--   A: begin; select public.employee_login('test-aksoy', 'qr-aksoy', 'Kaya', '1001');   -- ok, session minted
--   B: update public.employees set phone_last4 = '9999' where id = e;                  -- now waits for A
--   A: commit;
--   B: (returns) select count(*) from app.employee_sessions where employee_id = e;     -- 0 (was 1 without the lock)
-- And the other order: B: begin; update ... phone_last4 = '9999'; A: employee_login(...) waits; B: commit;
-- A: returns invalid_credentials (the row is re-checked against its new values).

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
  v_firm public.firms;
  v_key text := coalesce(public.normalize_name(coalesce(p_last_name, '')), '');
  v_ip text := app.request_ip_hash();
  v_retry_key integer;
  v_retry_ip integer;
  v_retry_long integer;
  v_long_window constant interval := interval '24 hours';
  v_matches uuid[];
  v_employee public.employees;
  v_token text;
  v_expires timestamptz;
begin
  select * into v_settings from public.tenant_settings where id;
  v_window := make_interval(mins => v_settings.login_lock_minutes);

  select * into v_firm
  from public.firms
  where slug = lower(btrim(coalesce(p_firm_slug, ''))) and qr_token = coalesce(p_qr_token, '');

  -- Serialize attempts on the same key so parallel requests cannot exceed the limit.
  perform pg_advisory_xact_lock(hashtextextended('employee_login|' || coalesce(v_firm.id::text, '') || '|' || coalesce(v_key, ''), 0));
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended('employee_login_ip|' || v_ip, 0));
  end if;

  -- Lock per (firm, last name): failures in the short window, and a long 24-hour window. Successes never
  -- reset the count: every employee with the same last name shares the key, so one person's own successful
  -- logins must not clear the failures recorded while someone guessed a colleague's last 4 digits (#142).
  if v_firm.id is not null and v_key <> '' then
    select ceil(extract(epoch from (max(a.created_at) + v_window - now())))::integer
      into v_retry_key
    from (
      select la.created_at
      from public.login_attempts la
      where la.firm_id = v_firm.id
        and la.last_name_key = v_key
        and not la.success
        and la.created_at > now() - v_window
      order by la.created_at desc, la.id desc
      limit v_settings.login_max_attempts
    ) a
    having count(*) >= v_settings.login_max_attempts;

    select ceil(extract(epoch from (max(a.created_at) + v_long_window - now())))::integer
      into v_retry_long
    from (
      select la.created_at
      from public.login_attempts la
      where la.firm_id = v_firm.id
        and la.last_name_key = v_key
        and not la.success
        and la.created_at > now() - v_long_window
      order by la.created_at desc, la.id desc
      limit v_settings.login_max_attempts * 4
    ) a
    having count(*) >= v_settings.login_max_attempts * 4;
  end if;

  -- Lock per IP, independent of the last name (scanning different last names). Threshold: 4x.
  if v_ip is not null then
    select ceil(extract(epoch from (max(a.created_at) + v_window - now())))::integer
      into v_retry_ip
    from (
      select la.created_at
      from public.login_attempts la
      where la.ip_hash = v_ip and not la.success and la.created_at > now() - v_window
      order by la.id desc
      limit v_settings.login_max_attempts * 4
    ) a
    having count(*) >= v_settings.login_max_attempts * 4;
  end if;

  if coalesce(v_retry_key, 0) > 0 or coalesce(v_retry_long, 0) > 0 or coalesce(v_retry_ip, 0) > 0 then
    -- Attempts are not recorded while locked; otherwise an attacker could extend the lock forever.
    return jsonb_build_object(
      'ok', false, 'error', 'locked',
      'retry_after', greatest(coalesce(v_retry_key, 0), coalesce(v_retry_long, 0), coalesce(v_retry_ip, 0))
    );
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

  insert into public.login_attempts (firm_id, last_name_key, ip_hash, success)
  values (v_firm.id, nullif(v_key, ''), v_ip, coalesce(cardinality(v_matches), 0) = 1);

  if coalesce(cardinality(v_matches), 0) <> 1 then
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

