-- #7 Çalışan girişi ve çalışan işlemleri. Tasarım: docs/adr/0003-calisan-oturumu.md.
-- Çalışan Supabase Auth kullanıcısı değildir. Giriş ve sonraki her işlem security definer RPC'lerden geçer;
-- istemci yalnızca opak bir oturum token'ı tutar, veritabanında token'ın sha256 özeti saklanır.
-- Hatalar exception yerine {ok:false,error} döner: böylece giriş denemesi kaydı geri alınmaz.

-- ---------------------------------------------------------------------------
-- İç tablolar (app şeması API'ye açık değil; tablo yetkileri ayrıca kapatılır)
-- ---------------------------------------------------------------------------

-- Tenant'a özel gizli değerler. IP adresleri bu tuzla özetlenir, düz IP saklanmaz.
create table app.config (
  id boolean primary key default true check (id),
  ip_hash_salt text not null default encode(extensions.gen_random_bytes(16), 'hex')
);
insert into app.config (id) values (true);

create table app.employee_sessions (
  token_hash bytea primary key,
  employee_id uuid not null references public.employees (id) on delete cascade,
  firm_id uuid not null references public.firms (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index employee_sessions_employee_idx on app.employee_sessions (employee_id);
create index employee_sessions_firm_idx on app.employee_sessions (firm_id);
create index employee_sessions_expires_idx on app.employee_sessions (expires_at);

alter table app.config enable row level security;
alter table app.employee_sessions enable row level security;
revoke all on app.config, app.employee_sessions from public, anon, authenticated;

-- IP kilidi firma ve soyaddan bağımsız da sayılır.
create index login_attempts_ip_time_idx on public.login_attempts (ip_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- Yardımcılar
-- ---------------------------------------------------------------------------

-- İstemci IP'sinin tuzlu özeti. Supabase önündeki Cloudflare `cf-connecting-ip`'yi yazar ve istemci
-- değiştiremez; yoksa X-Forwarded-For'un ilk değeri. IP bulunamazsa null (yalnızca IP kilidi devre dışı kalır).
create function app.request_ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text;
begin
  v_ip := coalesce(
    nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '')
  );
  if v_ip is null then
    return null;
  end if;
  return encode(sha256(convert_to((select ip_hash_salt from app.config where id) || '|' || v_ip, 'UTF8')), 'hex');
end;
$$;

-- Geçerli oturum: süresi dolmamış, çalışan ve firma aktif. Değilse satır dönmez.
create function app.session(p_token text)
returns table (employee_id uuid, firm_id uuid, package_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  v_hash := sha256(convert_to(p_token, 'UTF8'));

  return query
  select s.employee_id, s.firm_id, f.package_id
  from app.employee_sessions s
  join public.employees e on e.id = s.employee_id and e.is_active
  join public.firms f on f.id = s.firm_id and f.is_active and e.firm_id = f.id
  where s.token_hash = v_hash and s.expires_at > now();

  -- Son görülme: her istekte yazmamak için en fazla 5 dakikada bir.
  update app.employee_sessions
  set last_seen_at = now()
  where token_hash = v_hash and last_seen_at < now() - interval '5 minutes';
end;
$$;

revoke execute on function app.request_ip_hash(), app.session(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Giriş
-- ---------------------------------------------------------------------------

-- Dönüş:
--   {ok:true, token, expires_at, employee:{id, first_name, last_name}, firm:{id, name, slug, logo_path}}
--   {ok:false, error:'invalid_credentials'}            eşleşme yok, çakışma, pasif çalışan/firma, yanlış QR
--   {ok:false, error:'locked', retry_after:<saniye>}  deneme sınırı (arayüz 429 gibi gösterir)
create function public.employee_login(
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

  -- Aynı anahtara paralel denemeler sınırı aşmasın.
  perform pg_advisory_xact_lock(hashtextextended('employee_login|' || coalesce(v_firm.id::text, '') || '|' || coalesce(v_key, ''), 0));
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended('employee_login_ip|' || v_ip, 0));
  end if;

  -- Kilit: (firma, soyad) için son başarılı girişten bu yana pencere içindeki hatalı denemeler.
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
        and la.id > coalesce((
          select max(ok.id) from public.login_attempts ok
          where ok.firm_id = v_firm.id and ok.last_name_key = v_key and ok.success
        ), 0)
      order by la.id desc
      limit v_settings.login_max_attempts
    ) a
    having count(*) >= v_settings.login_max_attempts;
  end if;

  -- Kilit: IP başına, soyaddan bağımsız (farklı soyadları deneyerek tarama). Eşik 4 katı.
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

  if coalesce(v_retry_key, 0) > 0 or coalesce(v_retry_ip, 0) > 0 then
    -- Kilitliyken deneme yazılmaz; yoksa saldırgan kilidi sonsuza kadar uzatabilirdi.
    return jsonb_build_object(
      'ok', false, 'error', 'locked',
      'retry_after', greatest(coalesce(v_retry_key, 0), coalesce(v_retry_ip, 0))
    );
  end if;

  -- Eşleşme: tek sorgu; soyad mı 4 hane mi yanlış, ayırt edilmez. Çakışma (birden çok eşleşme) de hata sayılır;
  -- yönetici public.employee_login_conflicts görünümünde görür.
  if v_firm.id is not null and v_firm.is_active and coalesce(p_last4, '') ~ '^[0-9]{4}$' then
    select array_agg(e.id) into v_matches
    from public.employees e
    where e.firm_id = v_firm.id
      and e.last_name_key = v_key
      and e.phone_last4 = p_last4
      and e.is_active;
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

create function public.employee_logout(p_token text)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  delete from app.employee_sessions
  where p_token ~ '^[0-9a-f]{64}$' and token_hash = sha256(convert_to(p_token, 'UTF8'));
  select jsonb_build_object('ok', true);
$$;

-- ---------------------------------------------------------------------------
-- Haftalık menü ve seçimler
-- ---------------------------------------------------------------------------

-- Dönüş: {ok:true, week_start, categories:[…paket kuralları], days:[{day, is_open, deadline, items, selections}]}
--        {ok:false, error:'session_invalid'}
-- Yalnızca firmanın paketinin yayınlanmış menüsü görünür.
create function public.employee_week(p_token text, p_week_start date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_week date := date_trunc('week', coalesce(p_week_start, current_date))::date;
begin
  select * into v_s from app.session(p_token);
  if v_s.employee_id is null then
    return jsonb_build_object('ok', false, 'error', 'session_invalid');
  end if;

  return jsonb_build_object(
    'ok', true,
    'week_start', v_week,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'key', c.key, 'name_i18n', c.name_i18n,
        'option_count', pr.option_count, 'pick_count', pr.pick_count
      ) order by c.sort, c.id)
      from public.package_rules pr
      join public.categories c on c.id = pr.category_id
      where pr.package_id = v_s.package_id
    ), '[]'),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'is_open', public.is_service_day(d.day),
        'deadline', public.selection_deadline(v_s.firm_id, d.day),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'category_id', mi.category_id,
            'dish', jsonb_build_object(
              'id', di.id, 'name_i18n', di.name_i18n, 'description_i18n', di.description_i18n,
              'image_path', di.image_path, 'tags', di.tags, 'allergens', di.allergens
            )
          ) order by mi.category_id, mi.sort, di.id)
          from public.weekly_menus wm
          join public.menu_items mi on mi.weekly_menu_id = wm.id
          join public.dishes di on di.id = mi.dish_id
          where wm.package_id = v_s.package_id
            and wm.week_start = v_week
            and wm.status = 'published'
            and mi.day = d.day
        ), '[]'),
        'selections', coalesce((
          select jsonb_agg(jsonb_build_object('category_id', se.category_id, 'dish_id', se.dish_id)
            order by se.category_id)
          from public.selections se
          where se.employee_id = v_s.employee_id and se.day = d.day
        ), '[]')
      ) order by d.day)
      from generate_series(0, 6) as g(i)
      cross join lateral (select v_week + g.i as day) d
    )
  );
end;
$$;

-- Seçim yap, değiştir ya da kaldır (p_dish_id null). Kurallar public.validate_selection trigger'ında;
-- kaldırmada kapanış saati burada kontrol edilir.
-- Dönüş: {ok:true} | {ok:false, error:'session_invalid'|'inactive'|'closed_day'|'cutoff_passed'|'not_on_menu'|'invalid'}
create function public.employee_select(p_token text, p_day date, p_category_id smallint, p_dish_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_hint text;
begin
  select * into v_s from app.session(p_token);
  if v_s.employee_id is null then
    return jsonb_build_object('ok', false, 'error', 'session_invalid');
  end if;
  if p_day is null or p_category_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  -- Bakım atlatması bu yoldan asla devreye girmesin.
  perform set_config('app.bypass_selection_rules', 'off', true);

  if p_dish_id is null then
    if now() >= public.selection_deadline(v_s.firm_id, p_day) then
      return jsonb_build_object('ok', false, 'error', 'cutoff_passed');
    end if;
    delete from public.selections
    where employee_id = v_s.employee_id and day = p_day and category_id = p_category_id;
    return jsonb_build_object('ok', true);
  end if;

  begin
    insert into public.selections (employee_id, firm_id, day, category_id, dish_id)
    values (v_s.employee_id, v_s.firm_id, p_day, p_category_id, p_dish_id)
    on conflict (employee_id, day, category_id)
    do update set dish_id = excluded.dish_id, updated_at = now();
  exception
    when sqlstate 'P0001' then
      get stacked diagnostics v_hint = pg_exception_hint;
      return jsonb_build_object('ok', false, 'error', coalesce(nullif(v_hint, ''), 'invalid'));
    when foreign_key_violation then
      return jsonb_build_object('ok', false, 'error', 'not_on_menu');
  end;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function
  public.employee_login(text, text, text, text, boolean),
  public.employee_logout(text),
  public.employee_week(text, date),
  public.employee_select(text, date, smallint, uuid)
from public;
grant execute on function
  public.employee_login(text, text, text, text, boolean),
  public.employee_logout(text),
  public.employee_week(text, date),
  public.employee_select(text, date, smallint, uuid)
to anon, authenticated, service_role;
