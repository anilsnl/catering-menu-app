# Plan — Çalışan girişi (#7)

1. Tasarım değişikliği: Edge Function + özel JWT yerine security definer RPC'ler ve opak token (ADR 0003).
2. Testler önce: `supabase/tests/database/employee_auth.test.sql`. Kapsam: giriş, QR, pasif çalışan/firma, token özeti, IP özeti, hafta, seçim/değiştirme/kaldırma, kapanış, kilit ve süresi, IP taraması, çıkış, pasife almada oturumun düşmesi.
3. Migration: `app.config` (IP tuzu), `app.employee_sessions`, `app.request_ip_hash()`, `app.session()`, dört RPC.
4. Uzak doğrulama: önce migration + testler tek geri alınan işlemde (26/27; kilit testi aynı işlemde `now()` sabit olduğu için başarısız oldu, "son başarılı girişten sonra" karşılaştırması `id` ile yapılacak şekilde düzeltildi), sonra migration uygulandı; testler kalıcı fonksiyonlara karşı tekrar çalıştırıldı: 27/27.
5. Tipler: `packages/supabase` (RPC argümanları ve dönüş tipleri).
