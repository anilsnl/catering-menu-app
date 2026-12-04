# Plan — Veri modeli (#5)

1. Tek migration ile tablolar, kısıtlar, i18n `jsonb` kontrolleri; RLS tüm tablolarda açık, politika yok (#6).
2. Kurallar DB'de: kontenjan (firma satırı kilitli), seçim doğrulama (servis günü, firma kapanış saati, yayındaki menü, aktif çalışan), menü satırı doğrulama.
3. Rapor fonksiyonları security invoker.
4. Doğrulama: Aroma Yemek projesinde geri alınan işlem içinde senaryolar + pgTAP (22 test).
5. Advisor: eksik FK indeksleri, `rls_auto_enable()` RPC erişimi kapatıldı.
6. Tipler `packages/supabase`, seed yerel geliştirme için, tenant.json Supabase alanları.
