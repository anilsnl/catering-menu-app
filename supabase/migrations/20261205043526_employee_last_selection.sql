-- #16, #25 Çalışan listesinde "son seçim" bilgisi (bugün 09:12 seçti / dün seçti / henüz seçmedi).
-- Seçim satırları (çalışan × gün × kategori) PostgREST'in satır sınırını (max_rows) aştığı için istemcide
-- hesaplanamaz; görünüm çalışan başına tek satır verir. security_invoker: `selections` RLS'i uygulanır
-- (catering yöneticisi tüm firmalar, firma yetkilisi yalnızca kendi firmaları). firm_id gruplama kolonu
-- olduğu için `?firm_id=eq.<id>` süzgeci gruplamadan önce uygulanır (selections_firm_day_idx).
create view public.employee_last_selection
with (security_invoker = true) as
select
  s.employee_id,
  s.firm_id,
  max(s.updated_at) as last_selected_at
from public.selections s
group by s.employee_id, s.firm_id;

comment on view public.employee_last_selection is
  'Çalışan başına son seçim işleminin zamanı (seçim ya da değişiklik). Hiç seçmeyen çalışan görünmez.';

revoke all on public.employee_last_selection from public, anon, authenticated;
grant select on public.employee_last_selection to authenticated, service_role;
