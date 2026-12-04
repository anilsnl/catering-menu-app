# Tenant modeli

- **Satış modeli:** SaaS değil; her catering müşterisine ayrı kurulum. Sonradan SaaS'a geçiş ihtimali açık ama hedef değil.
- **Hesap sahipliği:** Supabase ve Cloudflare hesapları müşteride; geliştiriciye token verilir. Böylece Supabase ücretsiz planın 2 proje sınırına takılınmaz, veri ve fatura müşteride kalır.
- **Aroma Yemek:** Supabase projesi `aroma app` (ref `xzozaitttqlqgglemciy`, eu-west-1), müşterinin hesabında; alan adı aromayemek.com.
- **Konfigürasyon:** `tenants/<slug>/tenant.json` (şema: `packages/config/tenant.schema.json`) + `tenants/<slug>/assets/`. Secret'lar GitHub Environment `tenant-<slug>`.
- **Alan adları:** kök = landing; `admin.` ve `menu.` önekleri tenant.json'dan değiştirilebilir.
- **Deploy:** Hedef `deploy-tenant` workflow'u (workflow_dispatch, girdi: tenant; #30–#32). O gelene kadar kurulum elle, `docs/tenant-onboarding.md`'deki komutlarla.
- **Landing yayını:** Cloudflare deploy hook'u Direct Upload projelerinde yok; yol açık soru #15.
- **İşletim:** Günlük keep-alive + `pg_dump` yedeği; Supabase ücretsiz planı 7 gün düşük aktivitede projeyi duraklatıyor ve otomatik yedek vermiyor.

Ayrıntı: `docs/architecture.md`, `docs/tenant-onboarding.md`.
