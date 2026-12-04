# catering-menu-app

Catering firmaları için menü seçim sistemi. Her müşteri (tenant) kendi alan adında, kendi Supabase ve Cloudflare hesabında çalışan ayrı bir kurulum alır. Kod tek repoda; müşteriye özel olan her şey `tenants/<slug>/` altındadır.

## Her tenant'ta 3 site

| Adres | Uygulama | Kim kullanır |
|---|---|---|
| `domain.com` | `apps/landing` (Astro, statik) | Ziyaretçiler: tanıtım, slider, öne çıkan yemekler, yetkili kartvizitleri, WhatsApp |
| `admin.domain.com` | `apps/admin` (Vite + React) | Catering yöneticisi; kısıtlı yetkiyle firma yetkilileri |
| `menu.domain.com/<firma>` | `apps/menu` (Vite + React) | Çalışanlar: QR → giriş → günlük menü seçimi |

Backend: Supabase (Postgres + RLS, Auth, Storage, Edge Functions). Barındırma ve DNS: Cloudflare (Pages).

## Repo yapısı

```
apps/            landing, admin, menu
packages/        ui (Liquid Glass tasarım sistemi), config (tenant şeması), i18n (TR/EN sözlükler), supabase (tipler + istemci)
supabase/        migrations, functions, seed
tenants/<slug>/  tenant.json + marka varlıkları (gizli bilgi yok)
infra/           Cloudflare ve Supabase provizyon script'leri
docs/            mimari, ADR'ler, tenant kurulumu, tasarım dili, Superpowers planları (docs/plans)
knowledge/       LLM Wiki: raw/ (değişmez kaynaklar) + wiki/ (LLM'in tuttuğu bilgi tabanı)
```

## Geliştirme

Claude Code ile çalışılır: `CLAUDE.md` kuralları, Superpowers eklentisi (`.claude/settings.json`) ve `knowledge/wiki/` bilgi tabanı. Arayüz Türkçe (varsayılan) ve İngilizce.

## CI

Her PR ve `main` push'unda `.github/workflows/ci.yml` iki iş çalıştırır. Secret gerekmez.

- **Lint, tip, test, build:** ESLint, Prettier, `tsc`, Vitest (tenant şeması, çeviri anahtarları) ve build. Ayrıca istemci bundle'ında secret izi aranır.
- **Veritabanı testleri:** Yerel Supabase migration'ları ve seed'i yükler, ardından `supabase test db` pgTAP testlerini çalıştırır (şema kuralları, RLS rol matrisi, çalışan girişi).

Önerilen branch koruması (`Settings › Branches › main`): PR zorunlu, iki CI işi de zorunlu kontrol, doğrudan push kapalı.

Deploy: `.github/workflows/deploy-tenant.yml` (*Actions › Tenant deploy*), tenant seçerek veritabanı, Edge Function'lar ve üç site; secret'lar GitHub Environment `tenant-<slug>`'da. Kurulum ve ayrıntı: [Tenant kurulumu](docs/tenant-onboarding.md).

## Dokümanlar

- [Mimari](docs/architecture.md)
- [ADR 0001 — Ön yüz teknolojisi](docs/adr/0001-frontend-stack.md)
- [ADR 0002 — Çalışan verisi ve giriş](docs/adr/0002-calisan-verisi-ve-giris.md)
- [ADR 0003 — Çalışan oturumu](docs/adr/0003-calisan-oturumu.md)
- [Tenant kurulumu](docs/tenant-onboarding.md)
- [Tasarım dili](docs/design.md)

## Durum

İskelet aşamasında. Yol haritası GitHub milestone'larında: M0 Altyapı → M1 Admin → M2 Menü → M3 Firma portalı → M4 Landing → M5 Provizyon → M6 Aroma Yemek canlıya geçiş.
