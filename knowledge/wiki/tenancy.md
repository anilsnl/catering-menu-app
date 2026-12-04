# Tenant modeli

- **Satış modeli:** SaaS değil; her catering müşterisine ayrı kurulum. Sonradan SaaS'a geçiş ihtimali açık ama hedef değil.
- **Hesap sahipliği:** Supabase ve Cloudflare hesapları müşteride; geliştiriciye token verilir. Böylece Supabase ücretsiz planın 2 proje sınırına takılınmaz, veri ve fatura müşteride kalır.
- **Aroma Yemek:** Supabase projesi `aroma app` (ref `xzozaitttqlqgglemciy`, eu-west-1), müşterinin hesabında; alan adı aromayemek.com.
- **Konfigürasyon:** `tenants/<slug>/tenant.json` (şema: `packages/config/tenant.schema.json`, zod karşılığı `@cma/config`) + `tenants/<slug>/assets/`. Secret'lar GitHub Environment `tenant-<slug>`.
- **Build'e enjeksiyon (#2):** Her build ve dev `TENANT=<slug>` ister; yoksa ya da `tenant.json` geçersizse alanı söyleyen hatayla durur. Vite eklentisi (`@cma/config/vite`) ve Astro entegrasyonu (`@cma/config/astro`) aynı `loadTenant`'ı kullanır. İstemciye `virtual:tenant` ile yalnızca public alanlar gider (ad, diller, saat dilimi, domain'ler, marka, Supabase URL ve publishable key). Marka dosyaları `dist/tenant/` altına kopyalanır; `--accent` tenant'tan gelir. Turbo önbelleği `TENANT`'a ve `tenants/**`'a göre ayrılır. Kontroller: `pnpm tenant:validate`, `pnpm check:bundle`, kodda tenant değeri arayan test.
- **Aroma Yemek marka dosyaları** henüz repoda yok (#35); build uyarıyla geçer, favicon ve logo eklenmez.
- **Alan adları:** kök = landing; `admin.` ve `menu.` önekleri tenant.json'dan değiştirilebilir.
- **Deploy (#32):** `.github/workflows/deploy-tenant.yml`: girdiler `tenant`, `targets` (db, functions, landing, admin, menu), `dry_run`; sıra plan → db → functions → build → Pages deploy → özet; başarısız adımdan sonra hiçbir şey deploy edilmez; yalnızca `main`'den. `repository_dispatch` `publish-landing` yalnızca landing. Secret'lar environment `tenant-<slug>`'da, yalnızca db/functions/deploy işlerinde.
- **Cloudflare provizyonu (#30):** `pnpm provision:cloudflare <slug>` Pages projelerini, alan adlarını, DNS'i, `www` → kök yönlendirmesini ve zone güvenlik ayarlarını kurar; idempotent, `--dry-run`, eksik yetkiyi ve DNS çakışmasını raporlar. İki Cloudflare token'ı: provizyon (geniş, bir kez) ve deploy (yalnızca Pages Edit, GitHub Environment'ta).
- **Supabase provizyonu (#31):** `pnpm provision:supabase <slug>`: yalnızca bekleyen migration'lar, bucket kontrolü, Auth ayarları, function secret'ları (`tenant.json` + ortam), Edge Function'lar, ilk catering yöneticisi. SMTP ve e-posta hız sınırı elle kalır (Dashboard).
- **Landing yayını:** Direct Upload projelerinde deploy hook yok. Karar (open-questions 15): `publish-landing` → GitHub `repository_dispatch` → `deploy-tenant` yalnızca landing. Token izni notu ve daha dar `workflow_dispatch` seçeneği aynı satırda.
- **İşletim:** Günlük keep-alive + `pg_dump` yedeği; Supabase ücretsiz planı 7 gün düşük aktivitede projeyi duraklatıyor ve otomatik yedek vermiyor.

Ayrıntı: `docs/architecture.md`, `docs/tenant-onboarding.md`.
