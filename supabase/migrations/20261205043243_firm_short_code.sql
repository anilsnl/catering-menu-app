-- #77 Firma kodu: QR okutamayan cihazlar için kısa kod, QR yenileme ve koddan giriş adresi.
-- Afişte `7Q4-X9M` biçiminde yazılır; çalışan menu.<alan-adı> açılışında elle girer ya da
-- menu.<alan-adı>/k/<kod> bağlantısını açar. İkisi de firmanın normal giriş ekranına (slug + QR token) götürür.
--
-- - Alfabe Crockford base32: 0-9 ve I, L, O, U dışındaki harfler (0/O ve 1/I/L karışmaz). 6 hane, 32^6 ≈ 1,07 milyar.
--   Saklanan biçim büyük harf ve tiresiz; girdi normalize edilir (büyük/küçük harf, tire, boşluk, O → 0, I/L → 1).
-- - Kod QR token'ına bağlıdır: token hangi yoldan değişirse değişsin (rotate_firm_qr ya da doğrudan update)
--   kod da yenilenir, eski kod geçersizleşir. Kod doğrudan değiştirilemez (short_code_readonly).
-- - firm_code_login(kod) anonimdir; firm_login_info ile aynı hata biçimini kullanır (invalid / inactive).
--   Kod 30 bit olduğundan taramaya karşı IP başına hatalı deneme sınırı vardır (locked, retry_after).
-- - Okuma yetkisi değişmez: firms RLS'i firma yetkilisine yalnızca kendi firmalarını (QR token ve kod dahil) verir.

-- ---------------------------------------------------------------------------
-- Kod üretimi ve normalize
-- ---------------------------------------------------------------------------

-- Rastgele kod. 256, 32'nin katı olduğundan bayt % 32 eşit dağılır.
create function app.random_firm_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', get_byte(r.b, g.i) % 32 + 1, 1), '' order by g.i)
  from (select extensions.gen_random_bytes(6) as b) r
  cross join generate_series(0, 5) as g(i);
$$;

-- Kullanılmayan bir kod (security definer: RLS'ten bağımsız bütün firmalara bakar).
create function app.unique_firm_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := app.random_firm_code();
    exit when not exists (select 1 from public.firms where short_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Girdiyi saklanan biçime çevirir; geçersizse null. Harf ve rakam dışındaki her şey (tire, boşluk,
-- otomatik düzeltmenin uzun tiresi) atılır. Türkçe klavyenin ı/İ harfleri de 1 sayılır.
create function app.normalize_firm_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when n.c ~ '^[0-9A-HJKMNP-TV-Z]{6}$' then n.c end
  from (
    select translate(
      regexp_replace(upper(translate(coalesce(p_code, ''), 'ıİ', 'II')), '[^0-9A-Z]', '', 'g'),
      'OIL', '011'
    ) as c
  ) n;
$$;

revoke execute on function app.random_firm_code(), app.unique_firm_code(), app.normalize_firm_code(text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Kolon: mevcut firmalar doldurulur
-- ---------------------------------------------------------------------------

alter table public.firms add column short_code text;

do $$
declare
  r record;
begin
  for r in select id from public.firms where short_code is null loop
    update public.firms set short_code = app.unique_firm_code() where id = r.id;
  end loop;
end;
$$;

alter table public.firms
  alter column short_code set not null,
  add constraint firms_short_code_key unique (short_code),
  add constraint firms_short_code_format check (short_code ~ '^[0-9A-HJKMNP-TV-Z]{6}$');

comment on column public.firms.short_code is
  'Firma kodu (#77): 6 haneli Crockford base32, büyük harf, tiresiz. QR token yenilenince yenilenir.';

-- Eklemede verilmezse üretilir (bakım ve testler geçerli bir kod verebilir). QR token değişince yenilenir;
-- token değişmeden doğrudan değiştirilemez.
create function app.firm_short_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.short_code := coalesce(new.short_code, app.unique_firm_code());
  elsif new.qr_token is distinct from old.qr_token then
    new.short_code := app.unique_firm_code();
  elsif new.short_code is distinct from old.short_code then
    raise exception 'Firma kodu doğrudan değiştirilemez; QR''ı yenile'
      using errcode = 'P0001', hint = 'short_code_readonly';
  end if;
  return new;
end;
$$;
revoke execute on function app.firm_short_code() from public, anon, authenticated;

create trigger firms_short_code
  before insert or update of qr_token, short_code on public.firms
  for each row execute function app.firm_short_code();

-- ---------------------------------------------------------------------------
-- QR'ı yenile (yalnızca catering yöneticisi)
-- ---------------------------------------------------------------------------

-- Yeni QR token (128 bit, 32 hane) ve trigger'ın ürettiği yeni kod. Eski QR ve eski kod hemen geçersizdir.
-- Açık çalışan oturumları sürer (oturum QR'a bağlı değildir).
create function public.rotate_firm_qr(p_firm_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_firm public.firms;
begin
  if not coalesce(app.is_catering_admin(), false) then
    raise exception 'QR''ı yalnızca catering yöneticisi yenileyebilir' using errcode = '42501';
  end if;
  update public.firms
  set qr_token = encode(extensions.gen_random_bytes(16), 'hex')
  where id = p_firm_id
  returning * into v_firm;
  if v_firm.id is null then
    raise exception 'Firma bulunamadı' using errcode = 'P0001', hint = 'firm_not_found';
  end if;
  return jsonb_build_object('qr_token', v_firm.qr_token, 'short_code', v_firm.short_code);
end;
$$;

revoke execute on function public.rotate_firm_qr(uuid) from public, anon;
grant execute on function public.rotate_firm_qr(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Koddan giriş adresi (oturumsuz)
-- ---------------------------------------------------------------------------

-- Hatalı kod denemeleri (IP'nin tuzlu özeti). Yalnızca sınır için; bir günden eskisi her hatada silinir
-- (pencere en fazla 1440 dk).
create table app.firm_code_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index firm_code_attempts_ip_idx on app.firm_code_attempts (ip_hash, created_at desc);
create index firm_code_attempts_time_idx on app.firm_code_attempts (created_at);
alter table app.firm_code_attempts enable row level security;
revoke all on app.firm_code_attempts from public, anon, authenticated;

-- Dönüş:
--   {ok:true, slug, qr_token}                       istemci /<slug>?q=<qr_token> adresine gider
--   {ok:false, error:'invalid'}                     biçimsiz ya da olmayan kod
--   {ok:false, error:'inactive', firm:{name}}       doğru kod, pasif firma (firm_login_info gibi)
--   {ok:false, error:'locked', retry_after}         IP başına hatalı deneme sınırı (giriş sınırının 4 katı)
create function public.firm_code_login(p_code text)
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
  v_retry integer;
  v_firm public.firms;
begin
  if v_ip is not null then
    select * into v_settings from public.tenant_settings where id;
    v_window := make_interval(mins => v_settings.login_lock_minutes);
    perform pg_advisory_xact_lock(hashtextextended('firm_code_ip|' || v_ip, 0));
    select ceil(extract(epoch from (max(a.created_at) + v_window - now())))::integer
      into v_retry
    from (
      select fa.created_at
      from app.firm_code_attempts fa
      where fa.ip_hash = v_ip and fa.created_at > now() - v_window
      order by fa.id desc
      limit v_settings.login_max_attempts * 4
    ) a
    having count(*) >= v_settings.login_max_attempts * 4;
    -- Kilitliyken deneme yazılmaz; yoksa kilit sonsuza kadar uzardı.
    if coalesce(v_retry, 0) > 0 then
      return jsonb_build_object('ok', false, 'error', 'locked', 'retry_after', v_retry);
    end if;
  end if;

  if v_code is not null then
    select * into v_firm from public.firms where short_code = v_code;
  end if;

  if v_firm.id is null then
    if v_ip is not null then
      delete from app.firm_code_attempts where created_at < now() - interval '1 day';
      insert into app.firm_code_attempts (ip_hash) values (v_ip);
    end if;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if not v_firm.is_active then
    return jsonb_build_object('ok', false, 'error', 'inactive', 'firm', jsonb_build_object('name', v_firm.name));
  end if;
  return jsonb_build_object('ok', true, 'slug', v_firm.slug, 'qr_token', v_firm.qr_token);
end;
$$;

revoke execute on function public.firm_code_login(text) from public;
grant execute on function public.firm_code_login(text) to anon, authenticated, service_role;
