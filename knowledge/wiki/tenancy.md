# Tenant modeli

- **Satış modeli:** SaaS değil; her catering müşterisine ayrı kurulum. Sonradan SaaS'a geçiş ihtimali açık ama hedef değil.
- **Hesap sahipliği:** Supabase ve Cloudflare hesapları müşteride; geliştiriciye token verilir. Böylece Supabase ücretsiz planın 2 proje sınırına takılınmaz, veri ve fatura müşteride kalır.
- **Konfigürasyon:** `tenants/<slug>/tenant.json` (şema: `packages/config/tenant.schema.json`) + `tenants/<slug>/assets/`. Secret'lar GitHub Environment `tenant-<slug>`.
- **Alan adları:** kök = landing; `admin.` ve `menu.` önekleri tenant.json'dan değiştirilebilir.
- **Deploy:** `deploy-tenant` workflow'u (workflow_dispatch, girdi: tenant). Cloudflare ve Supabase kurulumu script'le, idempotent.
- **İşletim:** Günlük keep-alive + `pg_dump` yedeği; Supabase ücretsiz planı 7 gün düşük aktivitede projeyi duraklatıyor ve otomatik yedek vermiyor.

Ayrıntı: `docs/architecture.md`, `docs/tenant-onboarding.md`.
