# Tenant kurulumu

Yeni bir müşteriyi canlıya almak için gereken adımlar. **[Script]** ile işaretli adımlar `infra/` altındaki script'lerle ya da `deploy-tenant` workflow'uyla otomatik yapılır; **[Manuel]** adımlar bir kerelik elle yapılır.

## 1. Müşteriden istenecekler [Manuel]

- [ ] Alan adı (örn. `aromayemek.com.tr`). Nameserver'lar müşterinin Cloudflare hesabına yönlendirilir.
- [ ] Cloudflare hesabı ve şu yetkilere sahip bir API token'ı: `Account › Cloudflare Pages: Edit`, `Zone › DNS: Edit`, `Zone › Zone: Read` (yalnızca ilgili zone).
- [ ] Supabase hesabı. Geliştirici organizasyona **Owner/Developer** olarak eklenir; proje müşterinin organizasyonunda açılır (bölge: Frankfurt `eu-central-1`).
- [ ] Logo (SVG tercih; açık ve koyu zemin için), favicon, marka vurgu rengi.
- [ ] Landing içeriği: slider görselleri, öne çıkan yemekler, yetkili kartvizitleri (ad, unvan, telefon, e-posta), WhatsApp numarası.
- [ ] Firma listesi, kontenjanlar, firma yetkililerinin e-postaları, çalışan Excel'leri.

## 2. Repoda tenant tanımı [Manuel]

```
tenants/<slug>/tenant.json     # packages/config/tenant.schema.json ile doğrulanır
tenants/<slug>/assets/         # logo.svg, logo-dark.svg, favicon.png, og.jpg
```

## 3. GitHub Environment [Manuel]

`Settings › Environments › tenant-<slug>` altında:

| Secret | Açıklama |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase CLI için kişisel erişim token'ı |
| `SUPABASE_PROJECT_REF` | Proje referansı |
| `SUPABASE_DB_PASSWORD` | `db push` için |
| `SUPABASE_DB_URL` | Session pooler bağlantı dizesi (şifre dahil); günlük yedek için |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Function secret'ı; landing build'i bunu kullanmaz |
| `CLOUDFLARE_API_TOKEN` | Yukarıdaki yetkilerle |
| `CLOUDFLARE_ACCOUNT_ID` | |

Gizli olmayan değerler (Supabase URL, anon key, zone adı) `tenant.json` içinde durabilir. Environment **variable** olarak: `BACKUP_AGE_RECIPIENT` (yedek şifreleme açık anahtarı; bkz. `docs/runbooks/yedek-geri-yukleme.md`).

## 4. Provizyon [Script]

`deploy-tenant` workflow'u (`workflow_dispatch`, girdi: `tenant`) şunları idempotent olarak yapar:

1. Supabase: `db push`, Edge Function deploy, function secret'ları, storage bucket'ları, Auth ayarları.
   - Function secret'ları `tenant.json`'dan: `ADMIN_URL` (`https://admin.<root>`), `TENANT_NAME`, `DEFAULT_LOCALE`, `LOCALES`. Cloudflare provizyonundan: `LANDING_DEPLOY_HOOK_URL` (landing Pages projesinin deploy hook'u).
   - Auth: yeni kayıt kapalı; site URL `https://admin.<root>`; yönlendirme adresleri `https://admin.<root>/**`; davet ve şifre sıfırlama şablonları `supabase/templates/` (konu satırları tenant adı ve varsayılan dille); özel SMTP (#31).
2. Cloudflare: `<slug>-landing`, `<slug>-admin`, `<slug>-menu` Pages projeleri; custom domain'ler (`domain.com`, `www`, `admin.`, `menu.`); DNS kayıtları; landing deploy hook'u (URL'si Supabase function secret'ına yazılır).
3. Üç sitenin build ve deploy'u.

## 5. İlk veri [Manuel + Script]

- [ ] İlk `catering_admin` kullanıcısını davet et: `SUPABASE_SERVICE_ROLE_KEY=… node infra/scripts/invite-admin.mjs <slug> <e-posta> "<Ad Soyad>"`. Sonraki kullanıcılar admin panelinden davet edilir.
- [ ] Yemekleri ve fotoğrafları gir; firmaları, paketleri ve çalışanları Excel ile içe aktar.
- [ ] Firma QR afişlerini yazdır.

## 6. İşletim [Script]

- Günlük keep-alive ve `pg_dump` yedeği (`backup` workflow'u, tenant matrisi).
- Kontrol listesi: yedeğin oluştuğunu ve Supabase kullanımının (DB, egress) sınırların altında kaldığını aylık kontrol et.
