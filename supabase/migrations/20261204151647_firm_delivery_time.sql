-- #43 Firmanın teslim saati. Paketleme, mutfak dökümü ve etiket sırası buna göre.
-- Kapanış saati firma bazında ayrıca girilir (firms.cutoff_time; boşsa tenant varsayılanı).
-- Sabit "teslim − X dk" kuralı yok (müşteri kararı, 4 Aralık 2026).

alter table public.firms
  add column delivery_time time,
  add constraint firms_cutoff_before_delivery
    check (cutoff_time is null or delivery_time is null or cutoff_time < delivery_time);

comment on column public.firms.delivery_time is 'Teslim saati (tenant saat dilimi). Çıktı sırası buna göre.';
comment on column public.firms.cutoff_time is 'Seçim kapanış saati; boşsa tenant_settings.default_cutoff_time. Teslim saatinden önce olmalı.';
