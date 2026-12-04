-- #5 Veri modeli: tablolar, kısıtlar, iş kuralı trigger'ları, rapor fonksiyonları.
-- Yetki politikaları #6'da. Bu migration tüm tablolarda RLS'i açar ve hiç politika eklemez:
-- anon/authenticated rolleri hiçbir satırı göremez, yalnızca service_role ve postgres erişir.
-- Kararlar: docs/architecture.md, docs/adr/0002-calisan-verisi-ve-giris.md, knowledge/wiki/.

-- ---------------------------------------------------------------------------
-- Yardımcı fonksiyonlar
-- ---------------------------------------------------------------------------

-- Soyad karşılaştırma anahtarı: Türkçe karakterleri ASCII'ye indirger, büyük harf yapar,
-- baştaki/sondaki ve birden fazla boşluğu temizler. "Şahin", "sahin", "ŞAHİN " → "SAHIN".
create function public.normalize_name(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select upper(
    regexp_replace(
      btrim(translate(p, 'çÇğĞıIİiöÖşŞüÜâÂîÎûÛ', 'cCgGiIIiOOsSuUaAiIuU')),
      '\s+', ' ', 'g'
    )
  );
$$;

-- Çevrilebilir alan kontrolü: {"tr": "...", "en": "..."} biçiminde, en az bir dil dolu.
create function public.is_i18n(p jsonb)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) e
      where e.key !~ '^[a-z]{2}$' or jsonb_typeof(e.value) <> 'string'
    );
$$;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ayarlar ve servis takvimi
-- ---------------------------------------------------------------------------

-- Tek satırlık tenant ayarları.
create table public.tenant_settings (
  id boolean primary key default true check (id),
  timezone text not null default 'Europe/Istanbul',
  default_cutoff_time time not null default '10:30',
  default_workdays smallint[] not null default '{1,2,3,4,5}'
    check (default_workdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  login_max_attempts smallint not null default 5 check (login_max_attempts between 1 and 50),
  login_lock_minutes smallint not null default 15 check (login_lock_minutes between 1 and 1440),
  kvkk_url text,
  updated_at timestamptz not null default now()
);
insert into public.tenant_settings (id) values (true);

-- Varsayılan iş günlerini gün bazında ezer: hafta sonu açılabilir, iş günü kapatılabilir.
create table public.service_days (
  day date primary key,
  is_open boolean not null,
  note text,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Menü içeriği
-- ---------------------------------------------------------------------------

create table public.categories (
  id smallint generated always as identity primary key,
  key text not null unique check (key ~ '^[a-z_]+$'),
  name_i18n jsonb not null check (public.is_i18n(name_i18n)),
  sort smallint not null default 0
);

-- Referans veri: her tenant'ta aynı dört kategori. Sıra ve adlar admin'den değiştirilebilir.
insert into public.categories (key, name_i18n, sort) values
  ('soup',    '{"tr": "Çorba", "en": "Soup"}', 1),
  ('main',    '{"tr": "Ana yemek", "en": "Main course"}', 2),
  ('side',    '{"tr": "Yardımcı", "en": "Side"}', 3),
  ('dessert', '{"tr": "Tatlı / meyve", "en": "Dessert / fruit"}', 4);

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  category_id smallint not null references public.categories (id),
  name_i18n jsonb not null check (public.is_i18n(name_i18n) and name_i18n <> '{}'),
  description_i18n jsonb not null default '{}' check (public.is_i18n(description_i18n)),
  allergens text[] not null default '{}',
  tags text[] not null default '{}'
    check (tags <@ '{vegetarian,vegan,gluten_free,spicy}'::text[]),
  image_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dishes_category_idx on public.dishes (category_id) where is_active;

create table public.packages (
  id uuid primary key default gen_random_uuid(),
  name_i18n jsonb not null check (public.is_i18n(name_i18n) and name_i18n <> '{}'),
  description_i18n jsonb not null default '{}' check (public.is_i18n(description_i18n)),
  cover_path text,
  sort smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Paket kuralı: kategori başına sunulacak seçenek sayısı. Çalışan her kategoriden pick_count kadar seçer.
create table public.package_rules (
  package_id uuid not null references public.packages (id) on delete cascade,
  category_id smallint not null references public.categories (id),
  option_count smallint not null check (option_count between 1 and 10),
  pick_count smallint not null default 1 check (pick_count between 0 and 1),
  primary key (package_id, category_id)
);

-- ---------------------------------------------------------------------------
-- Firmalar, kullanıcılar, çalışanlar
-- ---------------------------------------------------------------------------

create table public.firms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  package_id uuid not null references public.packages (id) on delete restrict,
  quota integer not null default 0 check (quota >= 0),
  cutoff_time time, -- boşsa tenant_settings.default_cutoff_time
  logo_path text,
  qr_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index firms_package_idx on public.firms (package_id);

-- Supabase Auth kullanıcıları (catering admin ve firma yetkilisi). Çalışanlar Auth kullanıcısı değildir.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('catering_admin', 'firm_admin')),
  full_name text,
  created_at timestamptz not null default now()
);

create table public.firm_admins (
  user_id uuid not null references auth.users (id) on delete cascade,
  firm_id uuid not null references public.firms (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, firm_id)
);
create index firm_admins_firm_idx on public.firm_admins (firm_id);

-- Tam telefon numarası tutulmaz (ADR 0002); giriş anahtarı soyad + son 4 hane.
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete restrict,
  first_name text not null check (length(btrim(first_name)) between 1 and 80),
  last_name text not null check (length(btrim(last_name)) between 1 and 80),
  last_name_key text generated always as (public.normalize_name(last_name)) stored,
  phone_last4 char(4) not null check (phone_last4 ~ '^[0-9]{4}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index employees_login_idx on public.employees (firm_id, last_name_key, phone_last4) where is_active;

-- Aynı firmada aynı giriş anahtarına sahip aktif çalışanlar (ikisi de giriş yapamaz, admin uyarılır).
create view public.employee_login_conflicts
with (security_invoker = true) as
select
  firm_id,
  last_name_key,
  phone_last4,
  count(*) as employee_count,
  array_agg(id order by created_at) as employee_ids
from public.employees
where is_active
group by firm_id, last_name_key, phone_last4
having count(*) > 1;

-- Kontenjan: bir firmanın aktif çalışan sayısı quota'yı aşamaz. Firma satırı kilitlenir ki
-- eşzamanlı eklemeler sınırı birlikte aşamasın.
create function public.enforce_firm_quota()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_quota integer;
  v_active integer;
begin
  if not new.is_active then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.is_active and old.firm_id = new.firm_id then
    return new;
  end if;

  select quota into v_quota from public.firms where id = new.firm_id for update;

  select count(*) into v_active
  from public.employees
  where firm_id = new.firm_id and is_active and id <> new.id;

  if v_active >= v_quota then
    raise exception 'Firma kontenjanı dolu (% / %)', v_active, v_quota
      using errcode = 'P0001', hint = 'quota_exceeded';
  end if;
  return new;
end;
$$;

create trigger employees_quota
  before insert or update of is_active, firm_id on public.employees
  for each row execute function public.enforce_firm_quota();

-- Kontenjan mevcut aktif çalışan sayısının altına indirilemez.
create function public.enforce_quota_not_below_active()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_active integer;
begin
  select count(*) into v_active from public.employees where firm_id = new.id and is_active;
  if new.quota < v_active then
    raise exception 'Kontenjan aktif çalışan sayısının (%) altına indirilemez', v_active
      using errcode = 'P0001', hint = 'quota_below_active';
  end if;
  return new;
end;
$$;

create trigger firms_quota_floor
  before update of quota on public.firms
  for each row execute function public.enforce_quota_not_below_active();

-- Çalışan girişi denemeleri (#7 deneme sınırı). Yalnızca Edge Function (service_role) yazar.
create table public.login_attempts (
  id bigint generated always as identity primary key,
  firm_id uuid references public.firms (id) on delete cascade,
  last_name_key text,
  ip_hash text,
  success boolean not null,
  created_at timestamptz not null default now()
);
create index login_attempts_lookup_idx on public.login_attempts (firm_id, last_name_key, created_at desc);
create index login_attempts_ip_idx on public.login_attempts (firm_id, ip_hash, created_at desc);

-- ---------------------------------------------------------------------------
-- Haftalık menü ve seçimler
-- ---------------------------------------------------------------------------

create table public.weekly_menus (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.packages (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (package_id, week_start)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  weekly_menu_id uuid not null references public.weekly_menus (id) on delete cascade,
  day date not null,
  category_id smallint not null references public.categories (id),
  dish_id uuid not null references public.dishes (id) on delete restrict,
  sort smallint not null default 0,
  unique (weekly_menu_id, day, dish_id)
);
create index menu_items_day_idx on public.menu_items (day, category_id);

-- Menü satırı haftanın içinde olmalı ve yemeğin kategorisiyle aynı kategoride durmalı.
create function public.validate_menu_item()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_week_start date;
  v_dish_category smallint;
begin
  select week_start into v_week_start from public.weekly_menus where id = new.weekly_menu_id;
  if new.day < v_week_start or new.day > v_week_start + 6 then
    raise exception 'Menü günü (%) haftanın dışında (% başlangıçlı)', new.day, v_week_start
      using errcode = 'P0001', hint = 'day_outside_week';
  end if;
  select category_id into v_dish_category from public.dishes where id = new.dish_id;
  if v_dish_category <> new.category_id then
    raise exception 'Yemeğin kategorisi menü satırının kategorisiyle aynı değil'
      using errcode = 'P0001', hint = 'category_mismatch';
  end if;
  return new;
end;
$$;

create trigger menu_items_validate
  before insert or update on public.menu_items
  for each row execute function public.validate_menu_item();

create table public.selections (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete restrict,
  firm_id uuid not null references public.firms (id) on delete restrict,
  day date not null,
  category_id smallint not null references public.categories (id),
  dish_id uuid not null references public.dishes (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, day, category_id)
);
create index selections_day_idx on public.selections (day, firm_id);

-- Firmanın geçerli kapanış saati: firmaya özel değer, yoksa tenant varsayılanı.
create function public.effective_cutoff(p_firm_id uuid)
returns time
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select cutoff_time from public.firms where id = p_firm_id),
    (select default_cutoff_time from public.tenant_settings where id)
  );
$$;

-- Gün servis günü mü: service_days kaydı varsa o, yoksa varsayılan iş günleri.
create function public.is_service_day(p_day date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select is_open from public.service_days where day = p_day),
    (select extract(isodow from p_day)::smallint = any (default_workdays) from public.tenant_settings where id)
  );
$$;

-- Bir firmanın o günkü seçim kapanış anı (tenant saat dilimine göre).
create function public.selection_deadline(p_firm_id uuid, p_day date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_day + public.effective_cutoff(p_firm_id)) at time zone
    (select timezone from public.tenant_settings where id);
$$;

-- Seçim kuralları veritabanında: servis günü, kapanış saati, yayınlanmış menüde olma, aktif çalışan.
-- Bakım için (ör. geçmiş kayıt düzeltme) yalnızca açıkça istenirse atlanır:
--   set local app.bypass_selection_rules = 'on';  -- sadece postgres/service_role oturumlarında
create function public.validate_selection()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_firm_id uuid;
  v_package_id uuid;
  v_active boolean;
begin
  select e.firm_id, f.package_id, (e.is_active and f.is_active)
    into v_firm_id, v_package_id, v_active
  from public.employees e
  join public.firms f on f.id = e.firm_id
  where e.id = new.employee_id;

  new.firm_id := v_firm_id;

  if current_setting('app.bypass_selection_rules', true) = 'on'
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if not v_active then
    raise exception 'Çalışan ya da firma aktif değil' using errcode = 'P0001', hint = 'inactive';
  end if;
  if not public.is_service_day(new.day) then
    raise exception 'Bu gün servis günü değil' using errcode = 'P0001', hint = 'closed_day';
  end if;
  if now() >= public.selection_deadline(v_firm_id, new.day) then
    raise exception 'Seçim saati kapandı' using errcode = 'P0001', hint = 'cutoff_passed';
  end if;
  if not exists (
    select 1
    from public.menu_items mi
    join public.weekly_menus wm on wm.id = mi.weekly_menu_id
    where wm.package_id = v_package_id
      and wm.status = 'published'
      and mi.day = new.day
      and mi.category_id = new.category_id
      and mi.dish_id = new.dish_id
  ) then
    raise exception 'Yemek bu günün menüsünde yok' using errcode = 'P0001', hint = 'not_on_menu';
  end if;
  return new;
end;
$$;

create trigger selections_validate
  before insert or update on public.selections
  for each row execute function public.validate_selection();

-- ---------------------------------------------------------------------------
-- Landing içeriği
-- ---------------------------------------------------------------------------

create table public.landing_settings (
  id boolean primary key default true check (id),
  slogan_i18n jsonb not null default '{}' check (public.is_i18n(slogan_i18n)),
  whatsapp_phone text check (whatsapp_phone ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp_message_i18n jsonb not null default '{}' check (public.is_i18n(whatsapp_message_i18n)),
  address text,
  map_url text,
  opening_hours_i18n jsonb not null default '{}' check (public.is_i18n(opening_hours_i18n)),
  show_client_logos boolean not null default false,
  last_published_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.landing_settings (id) values (true);

create table public.landing_slides (
  id uuid primary key default gen_random_uuid(),
  image_path text not null,
  title_i18n jsonb not null default '{}' check (public.is_i18n(title_i18n)),
  subtitle_i18n jsonb not null default '{}' check (public.is_i18n(subtitle_i18n)),
  sort smallint not null default 0,
  updated_at timestamptz not null default now()
);

-- Kütüphaneden yemek ya da özel görsel.
create table public.landing_featured (
  id uuid primary key default gen_random_uuid(),
  dish_id uuid references public.dishes (id) on delete cascade,
  image_path text,
  title_i18n jsonb not null default '{}' check (public.is_i18n(title_i18n)),
  subtitle_i18n jsonb not null default '{}' check (public.is_i18n(subtitle_i18n)),
  sort smallint not null default 0,
  updated_at timestamptz not null default now(),
  check (dish_id is not null or image_path is not null)
);

create table public.landing_contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  title_i18n jsonb not null default '{}' check (public.is_i18n(title_i18n)),
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  show_whatsapp boolean not null default false,
  sort smallint not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger'ları
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenant_settings', 'service_days', 'dishes', 'packages', 'firms', 'employees',
    'weekly_menus', 'selections', 'landing_settings', 'landing_slides', 'landing_featured', 'landing_contacts'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
      t || '_touch', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Raporlar (security invoker: çağıranın RLS yetkisiyle çalışır)
-- ---------------------------------------------------------------------------

-- Mutfak listesi: o gün yemek bazında porsiyon.
create function public.daily_portions(p_day date)
returns table (category_id smallint, dish_id uuid, portions bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.category_id, s.dish_id, count(*)::bigint
  from public.selections s
  where s.day = p_day
  group by s.category_id, s.dish_id
  order by s.category_id, count(*) desc;
$$;

-- Firma bazında katılım: o gün seçim yapan çalışan sayısı / aktif çalışan sayısı.
create function public.firm_participation(p_day date)
returns table (firm_id uuid, selected_employees bigint, active_employees bigint, deadline timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    f.id,
    (select count(distinct s.employee_id) from public.selections s where s.firm_id = f.id and s.day = p_day),
    (select count(*) from public.employees e where e.firm_id = f.id and e.is_active),
    public.selection_deadline(f.id, p_day)
  from public.firms f
  where f.is_active
  order by f.name;
$$;

-- Aylık mutabakat (bilgi amaçlı): ayın servis günleri, o gün seçim yapan = teslim edilen porsiyon.
create function public.monthly_reconciliation(p_firm_id uuid, p_month date)
returns table (day date, selected_employees bigint, is_closed boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    d::date,
    (select count(distinct s.employee_id) from public.selections s where s.firm_id = p_firm_id and s.day = d::date),
    now() >= public.selection_deadline(p_firm_id, d::date)
  from generate_series(date_trunc('month', p_month), date_trunc('month', p_month) + interval '1 month - 1 day', interval '1 day') d
  where public.is_service_day(d::date)
  order by 1;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security: hepsi açık, politika yok (#6 ekler)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenant_settings', 'service_days', 'categories', 'dishes', 'packages', 'package_rules',
    'firms', 'profiles', 'firm_admins', 'employees', 'login_attempts',
    'weekly_menus', 'menu_items', 'selections',
    'landing_settings', 'landing_slides', 'landing_featured', 'landing_contacts'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Giriş denemeleri yalnızca Edge Function'ın (service_role) işi.
revoke all on table public.login_attempts from anon, authenticated;

-- Trigger fonksiyonları doğrudan çağrılmasın.
revoke execute on function
  public.touch_updated_at(), public.enforce_firm_quota(), public.enforce_quota_not_below_active(),
  public.validate_menu_item(), public.validate_selection()
from public, anon, authenticated;
