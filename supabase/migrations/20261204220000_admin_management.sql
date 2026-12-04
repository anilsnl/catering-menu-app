-- #70 Yönetici ve yetkili yönetimi.
-- Catering firmasının birden fazla yöneticisi, her firmanın birden fazla yetkilisi olabilir; bir kişi
-- birden fazla firmada yetkilidir (firm_admins çoktan çoğa, RLS zaten app.firm_ids() dizisiyle çalışıyor).
--
-- - profiles ve firm_admins'e API'den doğrudan yazılmaz; yazma yalnızca aşağıdaki RPC'lerden
--   (catering yöneticisi) ve davet Edge Function'ından (service_role) geçer.
-- - Son catering yöneticisi hiçbir yoldan kaldırılamaz (trigger; auth.users silinmesi dahil).
-- - Her ekleme, çıkarma ve rol değişikliği settings_audit'e yazılır (kim, kimi, hangi firma).
-- Ayrıntı: knowledge/wiki/roles.md, docs/architecture.md › Yönetici yönetimi.

-- ---------------------------------------------------------------------------
-- Doğrudan yazma kapalı
-- ---------------------------------------------------------------------------
drop policy admin_insert on public.profiles;
drop policy admin_update on public.profiles;
drop policy admin_delete on public.profiles;
drop policy admin_insert on public.firm_admins;
drop policy admin_update on public.firm_admins;
drop policy admin_delete on public.firm_admins;
revoke insert, update, delete, truncate on public.profiles, public.firm_admins from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Kayıt: kim yaptı? Oturumdaki kullanıcı; yoksa (service_role) çağıranın açıkça verdiği kişi.
-- app.actor yalnızca register_invited_admin içinde (service_role) set_config ile yazılır;
-- PostgREST pg_catalog'u sunmadığı için API kullanıcısı bu ayarı değiştiremez, değiştirse de
-- oturumu olan kullanıcıda auth.uid() önce gelir.
-- ---------------------------------------------------------------------------
create function app.current_actor()
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.uid(), nullif(current_setting('app.actor', true), '')::uuid);
$$;
revoke execute on function app.current_actor() from public, anon, authenticated;

create function app.audit_admin_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'created_at' end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'created_at' end;
  ch jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(coalesce(n, o)) loop
    if k <> 'user_id' and (o -> k) is distinct from (n -> k) then
      ch := ch || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
    end if;
  end loop;
  if ch <> '{}' then
    insert into public.settings_audit (actor, table_name, row_key, action, changes)
    values (app.current_actor(), tg_table_name, coalesce(n, o) ->> 'user_id', lower(tg_op), ch);
  end if;
  return null;
end;
$$;
revoke execute on function app.audit_admin_change() from public, anon, authenticated;

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function app.audit_admin_change();
create trigger firm_admins_audit after insert or delete on public.firm_admins
  for each row execute function app.audit_admin_change();

-- ---------------------------------------------------------------------------
-- Son catering yöneticisi korunur; kişi kendi yöneticiliğini kaldıramaz.
-- Eşzamanlı iki kaldırma birbirini görmeden son iki yöneticiyi silmesin diye danışma kilidi.
-- auth.users silindiğinde gelen cascade de buradan geçer.
-- ---------------------------------------------------------------------------
create function app.guard_catering_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'catering_admin' or (tg_op = 'UPDATE' and new.role = 'catering_admin') then
    return coalesce(new, old);
  end if;
  if auth.uid() = old.user_id then
    raise exception 'Kendi yöneticiliğini kaldıramazsın' using errcode = 'P0001', hint = 'self';
  end if;
  perform pg_advisory_xact_lock(hashtext('cma.catering_admins'));
  if not exists (
    select 1 from public.profiles where role = 'catering_admin' and user_id <> old.user_id
  ) then
    raise exception 'Son catering yöneticisi kaldırılamaz' using errcode = 'P0001', hint = 'last_catering_admin';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function app.guard_catering_admins() from public, anon, authenticated;

create trigger profiles_guard_catering_admins before update of role or delete on public.profiles
  for each row execute function app.guard_catering_admins();

-- Firma bağı yalnızca firma yetkilisi profiline kurulur (catering yöneticisi zaten tüm firmaları görür).
create function app.guard_firm_admin_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where user_id = new.user_id and role = 'firm_admin') then
    raise exception 'Firma bağı yalnızca firma yetkilisine kurulur' using errcode = 'P0001', hint = 'not_firm_admin';
  end if;
  return new;
end;
$$;
revoke execute on function app.guard_firm_admin_link() from public, anon, authenticated;

create trigger firm_admins_guard before insert or update on public.firm_admins
  for each row execute function app.guard_firm_admin_link();

-- ---------------------------------------------------------------------------
-- Liste: tüm panel kullanıcıları, e-posta ve son giriş (auth.users) ile. Yalnızca catering yöneticisi.
-- ---------------------------------------------------------------------------
create function public.admin_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role text,
  firm_ids uuid[],
  created_at timestamptz,
  last_sign_in_at timestamptz,
  pending boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  return query
  select p.user_id, u.email::text, p.full_name, p.role,
         coalesce((select array_agg(fa.firm_id order by fa.created_at, fa.firm_id)
                   from public.firm_admins fa where fa.user_id = p.user_id), '{}'),
         p.created_at, u.last_sign_in_at,
         u.last_sign_in_at is null
  from public.profiles p
  join auth.users u on u.id = p.user_id
  order by p.role, lower(coalesce(p.full_name, u.email));
end;
$$;

-- ---------------------------------------------------------------------------
-- Yetki ver: hesabı olan kişiyi ekler; hesabı yoksa davet gerektiğini söyler (Edge Function davet eder).
-- Var olan firma yetkilisini başka firmaya eklemek yeni davet açmaz.
-- Dönüş: {status: 'linked' | 'restored' | 'invite_required', user_id?}
--   linked: firma yetkilisi bu firmaya bağlandı
--   restored: hesap vardı ama yetkisi kaldırılmıştı; profil yeniden açıldı (şifresi aynı)
-- Hatalar (hint): invalid, firm_not_found, already_member, is_catering_admin, role_conflict; yetki 42501.
-- ---------------------------------------------------------------------------
create function public.grant_admin(
  p_email text,
  p_role text,
  p_firm_id uuid default null,
  p_full_name text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_user uuid;
  v_role text;
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254
     or coalesce(p_role, '') not in ('catering_admin', 'firm_admin')
     or (p_role = 'firm_admin') <> (p_firm_id is not null)
     or (v_name is not null and length(v_name) not between 2 and 120) then
    raise exception 'Geçersiz giriş' using errcode = 'P0001', hint = 'invalid';
  end if;
  if p_firm_id is not null and not exists (select 1 from public.firms where id = p_firm_id) then
    raise exception 'Firma yok' using errcode = 'P0001', hint = 'firm_not_found';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email;
  if v_user is null then
    return jsonb_build_object('status', 'invite_required');
  end if;

  select p.role into v_role from public.profiles p where p.user_id = v_user for update;

  if v_role is null then
    insert into public.profiles (user_id, role, full_name)
    values (v_user, p_role,
            coalesce(v_name, (select u.raw_user_meta_data ->> 'full_name' from auth.users u where u.id = v_user)));
    if p_firm_id is not null then
      insert into public.firm_admins (user_id, firm_id) values (v_user, p_firm_id);
    end if;
    return jsonb_build_object('status', 'restored', 'user_id', v_user);
  end if;

  if v_role = 'catering_admin' then
    raise exception 'Kişi zaten catering yöneticisi' using errcode = 'P0001',
      hint = case when p_role = 'catering_admin' then 'already_member' else 'is_catering_admin' end;
  end if;
  if p_role = 'catering_admin' then
    raise exception 'Kişi firma yetkilisi; önce yetkisi kaldırılmalı' using errcode = 'P0001', hint = 'role_conflict';
  end if;

  insert into public.firm_admins (user_id, firm_id) values (v_user, p_firm_id)
  on conflict do nothing;
  if not found then
    raise exception 'Kişi bu firmada zaten yetkili' using errcode = 'P0001', hint = 'already_member';
  end if;
  return jsonb_build_object('status', 'linked', 'user_id', v_user);
end;
$$;

-- Firma bağını kaldırır. Kişinin başka firması kalmasa da hesabı ve profili durur (yeniden eklenebilir).
-- Hata (hint): not_member; yetki 42501.
create function public.revoke_firm_admin(p_user_id uuid, p_firm_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  delete from public.firm_admins where user_id = p_user_id and firm_id = p_firm_id;
  if not found then
    raise exception 'Kişi bu firmada yetkili değil' using errcode = 'P0001', hint = 'not_member';
  end if;
end;
$$;

-- Panel yetkisini tamamen kaldırır (profil + tüm firma bağları). Auth hesabı kalır ama hiçbir veriyi
-- göremez (RLS her istekte profili okur); aynı e-posta grant_admin ile yeniden açılabilir.
-- Hatalar (hint): self, last_catering_admin, not_found; yetki 42501.
create function public.remove_admin(p_user_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not app.is_catering_admin() then
    raise exception 'Yalnızca catering yöneticisi' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Kendi yöneticiliğini kaldıramazsın' using errcode = 'P0001', hint = 'self';
  end if;
  delete from public.firm_admins where user_id = p_user_id;
  delete from public.profiles where user_id = p_user_id;
  if not found then
    raise exception 'Kullanıcı yok' using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- Davet Edge Function'ı yeni kullanıcının profilini ve firma bağını tek işlemde yazar; kayıtta
-- daveti yapan catering yöneticisi görünür. Yalnızca service_role.
create function public.register_invited_admin(
  p_user_id uuid,
  p_role text,
  p_full_name text,
  p_firm_id uuid,
  p_actor uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where user_id = p_actor and role = 'catering_admin') then
    raise exception 'Davet eden catering yöneticisi değil' using errcode = '42501';
  end if;
  perform set_config('app.actor', p_actor::text, true);
  insert into public.profiles (user_id, role, full_name) values (p_user_id, p_role, p_full_name);
  if p_firm_id is not null then
    insert into public.firm_admins (user_id, firm_id) values (p_user_id, p_firm_id);
  end if;
end;
$$;

revoke execute on function
  public.admin_users(),
  public.grant_admin(text, text, uuid, text),
  public.revoke_firm_admin(uuid, uuid),
  public.remove_admin(uuid),
  public.register_invited_admin(uuid, text, text, uuid, uuid)
from public, anon;
grant execute on function
  public.admin_users(),
  public.grant_admin(text, text, uuid, text),
  public.revoke_firm_admin(uuid, uuid),
  public.remove_admin(uuid)
to authenticated, service_role;
revoke execute on function public.register_invited_admin(uuid, text, text, uuid, uuid) from authenticated;
grant execute on function public.register_invited_admin(uuid, text, text, uuid, uuid) to service_role;
