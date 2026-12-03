# Mimari

## Dağıtım modeli: tenant başına tek kurulum

Bu bir SaaS değil. Her müşteri kendi kurulumunu alır:

- **Supabase projesi** müşterinin hesabında. Müşteri, geliştiriciye üyelik ve erişim token'ı verir.
- **Cloudflare hesabı ve alan adı** müşterinin. Geliştiriciye kapsamı daraltılmış bir API token'ı verilir.
- **Kod** bu repoda ortak. Müşteriye özel ayarlar `tenants/<slug>/tenant.json` içinde. Gizli bilgiler GitHub'da tenant başına ayrı **Environment** (`tenant-<slug>`) secret'larında tutulur.

```
GitHub Actions (workflow_dispatch: tenant=aroma-yemek)
   │  Environment: tenant-aroma-yemek  (SUPABASE_*, CLOUDFLARE_*)
   ├─► supabase db push + functions deploy        → müşterinin Supabase projesi
   └─► landing / admin / menu build + deploy       → müşterinin Cloudflare Pages projeleri
                                                      domain.com · admin.domain.com · menu.domain.com
```

## Alan adları

| Host | Pages projesi | Not |
|---|---|---|
| `domain.com` (+ `www`) | `<slug>-landing` | Statik; içerik admin'den "Yayınla" ile deploy hook üzerinden yeniden build edilir |
| `admin.domain.com` | `<slug>-admin` | SPA (`/* /index.html 200`) |
| `menu.domain.com` | `<slug>-menu` | SPA; `/:firmSlug` QR'ın gösterdiği adres |

Alt alan adı önekleri `tenant.json` içinden değiştirilebilir; varsayılanlar `admin` ve `menu`.

## Roller

| Rol | Nerede | Yetki |
|---|---|---|
| `catering_admin` | admin | Her şey: menü, yemekler, paketler, firmalar, çalışanlar, raporlar, landing içeriği |
| `firm_admin` | admin (kısıtlı görünüm, kendi e-posta + şifre kullanıcısı) | Yalnızca kendi firmasının çalışanları (kontenjan kadar) ve günlük mutabakat raporu |
| `employee` | menu | Kendi firmasının paketindeki o günün menüsünden seçim yapar |

Yetkiler ön yüzde menü gizleyerek değil, **RLS politikaları ve Postgres fonksiyonlarıyla** veritabanında uygulanır.

## Çalışan girişi

1. QR → `menu.domain.com/<firmSlug>`
2. Soyad + telefonun son 4 hanesi → Edge Function `employee-login`
3. Fonksiyon eşleşmeyi doğrular, deneme sınırını uygular ve `firm_id` + `employee_id` claim'li kısa ömürlü bir JWT döner.
4. Menü okuma ve seçim yazma RLS ile bu claim'lere bağlıdır. Kapanış saati kontrolü sunucuda yapılır, istemciye güvenilmez.

Soyad + 4 hane tahmin edilebilir bir anahtar. Bu yüzden firma, soyad ve IP başına deneme sınırı ile geçici kilit zorunludur.

## Veri modeli (taslak)

```
tenant_settings   (cutoff_time, default_workdays, branding overrides)
service_days      (date, is_open, note)                  -- varsayılan iş günlerini gün bazında ezer: hafta sonu açılabilir, iş günü kapatılabilir
categories        (id, name_i18n, sort)                       -- Çorba, Ana yemek, Yardımcı, Tatlı/meyve
dishes            (id, name_i18n, category_id, description_i18n, allergens[], tags[], image_path, is_active)
packages          (id, name_i18n, description_i18n, cover_path)
package_rules     (package_id, category_id, option_count, pick_count=1)
firms             (id, name, slug, package_id, quota, cutoff_time?, logo_path, qr_token, is_active)  -- cutoff_time boşsa tenant varsayılanı
firm_admins       (user_id, firm_id)
profiles          (user_id, role)                         -- catering_admin | firm_admin
employees         (id, firm_id, first_name, last_name, last_name_key, phone_last4, is_active)  -- tam telefon tutulmaz (ADR 0002)
weekly_menus      (id, package_id, week_start, status)    -- draft | published
menu_items        (weekly_menu_id, day, category_id, dish_id, sort)
selections        (employee_id, date, category_id, dish_id, created_at, updated_at)
landing_slides    (id, image_path, title_i18n, subtitle_i18n, sort)
landing_featured  (id, dish_id?, image_path?, title_i18n, sort) -- kütüphaneden ya da özel görsel
landing_contacts  (id, name, title, phone, email, whatsapp, sort)
```

Raporlar view veya RPC olarak: günlük porsiyon (yemek bazında), firma bazında katılım, aylık mutabakat (seçim yapan = teslim edilen porsiyon; yalnızca bilgi amaçlı, onay adımı yok).

`*_i18n` kolonları `jsonb`'dir (`{"tr": "…", "en": "…"}`) ve eksik dilde varsayılan dile düşer.

## Çok dil

Varsayılan `tr`, ikinci dil `en`; tenant bazında `tenant.json › i18n.locales`. Arayüz metinleri `packages/i18n` sözlüklerinden gelir (React: i18next, landing: Astro i18n yönlendirmesi `/en/…`). Ayrıntı: `knowledge/wiki/i18n.md`.

## Görseller

Supabase Storage bucket'ları: `dishes`, `landing`, `brand`. Görseller yüklenmeden önce tarayıcıda WebP'ye küçültülür (~1200 px ana görsel, ~400 px küçük görsel) ve uzun `Cache-Control` ile sunulur. Ücretsiz plandaki 5 GB aylık çıkış trafiği asıl dar boğaz. Sınıra yaklaşılırsa görseller Cloudflare R2'ye taşınır.

## Ücretsiz plan riskleri ve önlemler

| Risk | Önlem |
|---|---|
| Supabase ücretsiz projesi 7 gün düşük aktivitede duraklar | Günlük keep-alive cron'u (GitHub Actions) |
| Ücretsiz planda otomatik yedek yok | Günlük `pg_dump` → R2 veya özel artifact |
| Görsel trafiği 5 GB/ay | WebP + küçük görsel + uzun cache; gerekirse R2 |
| Cloudflare Workers ücretsiz: 10 ms CPU / 3 MB | SSR yok; siteler statik/SPA (bkz. ADR 0001) |
