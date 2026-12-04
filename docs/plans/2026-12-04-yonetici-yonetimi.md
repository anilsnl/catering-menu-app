# Plan: Yönetici ve yetkili yönetimi (#70)

Kaynak: `knowledge/raw/2026-12-04-yetkili-yonetimi.md`. Kurallar: `docs/architecture.md › Yönetici yönetimi`.

İki PR:

1. **Veri** (`70-yonetici-veri`): migration, pgTAP, `invite-user` değişikliği, tipler.
2. **Ekran** (`70-yonetici-ekrani`): Yöneticiler ekranı ve firma yetkilisi için firma seçici.

## 1. Veri tarafı

| Adım | Test önce | Sonuç |
|---|---|---|
| `profiles`, `firm_admins` doğrudan yazmaya kapalı | `rls.test.sql`: yetkili profiline yazamaz; `admin_management.test.sql`: admin de doğrudan yazamaz | Politikalar kaldırıldı, yetki geri alındı |
| Son catering yöneticisi, kendini kaldırma | silme, rol düşürme, auth.users cascade | `app.guard_catering_admins` (danışma kilidi) |
| Firma bağı yalnızca firma yetkilisine | catering yöneticisine bağ reddedilir | `app.guard_firm_admin_link` |
| `grant_admin` | linked, restored, invite_required, already_member, is_catering_admin, role_conflict, invalid, firm_not_found; yeni hesap açılmaz | RPC |
| `revoke_firm_admin`, `remove_admin` | RLS etkisi bir sonraki istekte; diğer yetkili etkilenmez | RPC |
| Kayıt | kim, kimi, hangi firma; davette davet eden | `app.audit_admin_change`, `app.current_actor` |
| `invite-user` | yetkisiz çağrı (pgTAP), Deno tip kontrolü | `register_invited_admin` ile tek işlem |

Mutasyon denemesi: koruma trigger'ı, yazma yetkisi ve kayıt trigger'ı ayrı ayrı kaldırılınca ilgili testler kırıldı.

## 2. Ekran sözleşmesi

**Bölüm:** `navigation.ts` → `{ key: "admins", path: "/yoneticiler", roles: ["catering_admin"] }`, ekran `apps/admin/src/features/admins/Page.tsx`.

**Veri:**

| Çağrı | Ne zaman | Sonuç |
|---|---|---|
| `rpc("admin_users")` | Liste | `{ user_id, email, full_name, role, firm_ids, created_at, last_sign_in_at, pending }[]` |
| `from("firms").select("id, name").order("name")` | Firma adları | |
| `rpc("grant_admin", { p_email, p_role, p_firm_id?, p_full_name? })` | Ekle | `GrantAdminResult` (`@cma/supabase`) |
| `functions.invoke("invite-user", { body: { email, full_name, role, firm_id?, locale } })` | `invite_required` dönerse | 201; 409 `user_exists` gelirse `grant_admin` bir kez daha |
| `rpc("revoke_firm_admin", { p_user_id, p_firm_id })` | Firmadan çıkar | |
| `rpc("remove_admin", { p_user_id })` | Yetkiyi kaldır | |

Hatalar Postgres `hint` ile gelir (`dbErrorHints`): `self`, `last_catering_admin`, `already_member`, `is_catering_admin`, `role_conflict`, `not_member`, `firm_not_found`, `invalid`, `not_found`. Her biri `admin.admins.errors.<hint>` metnine eşlenir.

**Ekran:**

- İki sekme: "Catering yöneticileri" ve "Firma yetkilileri". Liste satırı: ad, e-posta, durum (Davet bekliyor / Son giriş tarihi), firma yetkilisinde firma çipleri.
- "Yönetici ekle" / "Yetkili ekle": e-posta, ad, (yetkilide) firma. Sonuca göre mesaj: "Hesabı vardı, firmaya eklendi" / "Davet gönderildi".
- Kişi detayı (panel): firmaları, "Firmaya ekle" (firma seçimi), firma başına "Çıkar", "Yetkiyi kaldır". Kendi satırında kaldırma yok; son catering yöneticisinde kaldırma kapalı (sunucu yine de reddeder).
- Firma filtresi: `?firma=<id>`, firma detayı (#15) gelince oradan bu filtreyle açılır.
- Onaylar `GlassPanel` ile; sonuç `role="status"` ile duyurulur, odak tetikleyen öğeye döner.

**Firma seçici (firma yetkilisi, birden fazla firma):**

- Kabukta (üst çubuk ve kenar menü) firma seçici; tek firması olana gösterilmez.
- Seçim adreste: `?firma=<id>`; sayfalar arası korunur. Geçersiz ya da yetkisiz id ilk firmaya düşer (sunucu zaten yetkisini kontrol eder).
- `useSelectedFirm()` kancası: "Çalışanlarım" ve "Mutabakat" seçili firmayı buradan okur.

**Testler:** `apps/admin/e2e/admins.spec.ts` (Supabase taklidi): ekleme yolları (linked, invite), çıkarma, son yönetici hatası, axe, 390 px, ekran okuyucu duyurusu; firma seçici: iki firmalı yetkili geçiş yapar, adres korunur.
