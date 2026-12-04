-- #17 Çalışan içe aktarma, veri tarafı. Excel tarayıcıda okunur (SheetJS); telefonun yalnızca son 4 hanesi
-- istemcide ayrılıp gönderilir, tam numara sunucuya hiç gelmez (ADR 0002). `phone` alanı içeren satır reddedilir.
--
-- Akış: önce p_dry_run = true ile rapor alınır ve önizlenir; kullanıcı onaylarsa p_dry_run = false ile
-- aynı dosya tek çağrıda (tek transaction) yazılır. Yalnızca `insert` ve `reactivate` satırları yazılır.
--
-- Satır durumları:
--   insert          yeni çalışan (reason = login_conflict: aynı soyad + son 4 hane başka aktif çalışanda var)
--   reactivate      aynı ad, soyad ve son 4 haneyle pasif çalışan var, aktifleşir
--   exists          aynı kişi zaten aktif; dokunulmaz
--   duplicate       dosyada aynı kişi daha önceki bir satırda
--   invalid         reason: first_name | last_name | last4 | full_phone_not_allowed
--   quota_exceeded  kontenjan doldu; yazılmaz

create function public.import_employees(p_firm_id uuid, p_rows jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_quota integer;
  v_active integer;
  v_seen text[] := '{}';
  v_out jsonb := '[]';
  v_sum jsonb := '{"insert": 0, "reactivate": 0, "exists": 0, "invalid": 0, "duplicate": 0, "quota_exceeded": 0}';
  r record;
  v_first text;
  v_last text;
  v_last4 text;
  v_key text;
  v_status text;
  v_reason text;
  v_emp public.employees;
  v_id uuid;
begin
  if not ((select app.is_catering_admin()) or p_firm_id = any (app.firm_ids())) then
    raise exception 'Bu firmaya içe aktarma yetkin yok' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Satırlar bir JSON dizisi olmalı' using errcode = '22023';
  end if;

  -- Kontenjan sayımı tutarlı kalsın: firma satırı kilitlenir (kontenjan trigger'ı da aynı kilidi kullanır).
  select f.quota into v_quota from public.firms f where f.id = p_firm_id for update;
  if not found then
    raise exception 'Firma bulunamadı' using errcode = 'P0001', hint = 'firm_not_found';
  end if;
  select count(*) into v_active from public.employees e where e.firm_id = p_firm_id and e.is_active;

  for r in select value as j, ordinality as n from jsonb_array_elements(p_rows) with ordinality loop
    v_status := null;
    v_reason := null;
    v_id := null;
    v_first := btrim(coalesce(r.j ->> 'first_name', ''));
    v_last := btrim(coalesce(r.j ->> 'last_name', ''));
    v_last4 := btrim(coalesce(r.j ->> 'last4', ''));

    if jsonb_typeof(r.j) <> 'object' then
      v_status := 'invalid'; v_reason := 'row';
    elsif r.j ? 'phone' then
      v_status := 'invalid'; v_reason := 'full_phone_not_allowed';
    elsif length(v_first) not between 1 and 80 then
      v_status := 'invalid'; v_reason := 'first_name';
    elsif length(v_last) not between 1 and 80 then
      v_status := 'invalid'; v_reason := 'last_name';
    elsif v_last4 !~ '^[0-9]{4}$' then
      v_status := 'invalid'; v_reason := 'last4';
    end if;

    if v_status is null then
      v_key := public.normalize_name(v_last) || '|' || v_last4 || '|' || public.normalize_name(v_first);
      if v_key = any (v_seen) then
        v_status := 'duplicate';
      else
        v_seen := v_seen || v_key;

        select e.* into v_emp from public.employees e
        where e.firm_id = p_firm_id
          and e.last_name_key = public.normalize_name(v_last)
          and e.phone_last4 = v_last4
          and public.normalize_name(e.first_name) = public.normalize_name(v_first)
        order by e.is_active desc
        limit 1;

        if found and v_emp.is_active then
          v_status := 'exists';
          v_id := v_emp.id;
        elsif v_active >= v_quota then
          v_status := 'quota_exceeded';
        elsif found then
          v_status := 'reactivate';
          v_id := v_emp.id;
          v_active := v_active + 1;
          if not p_dry_run then
            update public.employees set is_active = true, updated_at = now() where id = v_emp.id;
          end if;
        else
          v_status := 'insert';
          v_active := v_active + 1;
          if exists (
            select 1 from public.employees e
            where e.firm_id = p_firm_id and e.is_active
              and e.last_name_key = public.normalize_name(v_last) and e.phone_last4 = v_last4
          ) then
            v_reason := 'login_conflict';
          end if;
          if not p_dry_run then
            insert into public.employees (firm_id, first_name, last_name, phone_last4)
            values (p_firm_id, v_first, v_last, v_last4)
            returning id into v_id;
          end if;
        end if;
      end if;
    end if;

    v_sum := jsonb_set(v_sum, array[v_status], to_jsonb((v_sum ->> v_status)::int + 1));
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'row', r.n, 'status', v_status, 'reason', v_reason, 'employee_id', v_id
    ));
  end loop;

  return jsonb_build_object('dry_run', p_dry_run, 'summary', v_sum, 'rows', v_out);
end;
$$;

revoke execute on function public.import_employees(uuid, jsonb, boolean) from public, anon;
grant execute on function public.import_employees(uuid, jsonb, boolean) to authenticated, service_role;
