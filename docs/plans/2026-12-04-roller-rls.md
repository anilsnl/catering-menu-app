# Plan — Roller ve RLS (#6)

1. `app` şemasında yardımcılar: `is_catering_admin()`, `firm_ids()` (security definer, API'ye kapalı).
2. Politikalar işlem başına tek kural (performans advisor'ı); `(select …)` initplan deseni.
3. Yazma yalnızca catering admin; `employees` için firma yetkilisi kendi firmasında ekler/günceller, silemez.
4. `anon` tablo okuyamaz; landing için `landing_content()` RPC'si.
5. Testler önce: `supabase/tests/database/rls.test.sql` (anon, profilsiz, yetkili, admin). Uzak projede geri alınan işlemde çalıştırıldı: 29/29.
6. Davet: Edge Function `invite-user` (çağıran catering admin mi kontrolü, yarım kayıtta kullanıcıyı siler), ilk admin için `infra/scripts/invite-admin.mjs`, e-posta şablonları `supabase/templates/`.
7. Açık kalan (issue'da işaretli): uzak Auth ayarları ve şablonların yazılması ve özel SMTP provizyonda (#31); uçtan uca davet/sıfırlama akışı admin kabuğu (#11) ve yetkili daveti ekranıyla (#15) doğrulanacak.
