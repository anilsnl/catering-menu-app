# Plan — Provizyon ve deploy-tenant (#30, #31, #32)

Amaç: yeni bir tenant'ı ve güncellemeleri elle iş olmadan ayağa kaldırmak. Üç PR, sırayla (her biri bir öncekinin dalından).

Ortak ilkeler:

- Script'ler `infra/scripts/*.ts`; Node 22 tip ayıklamasıyla, bağımlılıksız çalışır. Tenant bilgisi `@cma/config` (`loadTenant`).
- API çağrıları ince bir istemcinin arkasında (`lib/http.ts`): token yalnızca `Authorization` başlığında, dry-run'da GET dışı istek gönderilmez, her çıktı satırı logger'da maskelenir (`lib/log.ts`). Secret'lar yalnızca ortam değişkeninden; `--token` gibi argümanlar reddedilir.
- Akış: ön kontrol → mevcut durumu oku → plan → çakışmada hiçbir şey yapmadan dur → dry-run'da planı yaz → uygula. İkinci çalıştırma yalnızca okur.
- Testler Vitest + `fetch` taklidi (`lib/testing/`): idempotentlik, dry-run, eksik yetki, çakışma, secret maskeleme. Bu ortamdan gerçek API'ye istek atılmaz.

1. **Cloudflare (#30):** `provision-cloudflare.ts`. Token doğrulama; yetki yoklaması (Pages, Zone Read, DNS, Zone Settings, Single Redirect) ve eksikleri adıyla raporlama; Pages projeleri (direct upload), custom domain'ler, proxied CNAME'ler, www → kök (proxied A + Single Redirect kuralı, müşterinin kurallarına dokunmadan), Always Use HTTPS, min TLS 1.2, HSTS. Deploy hook yerine GitHub dispatch: `publish-landing` saf `trigger.ts` modülüne ayrılır (Vitest ile test), karar open-questions 15.
2. **Supabase (#31):** `provision-supabase.ts`. Management API + Supabase CLI (`link`, `db push --remote --yes`, `functions deploy`); bekleyen migration'lar uzak geçmişle karşılaştırılarak hesaplanır, yoksa CLI çağrılmaz; function secret'ları özetle (SHA-256) karşılaştırılır; Auth ayarları farkla yazılır; bucket'lar doğrulanır; ilk catering yöneticisi yoksa davet edilir.
3. **deploy-tenant (#32):** `.github/workflows/deploy-tenant.yml`. Plan işi (`deploy-plan.ts`, girdi doğrulama, Vitest) → db → functions → build → Pages deploy; `repository_dispatch` yalnızca landing. Aksiyonlar commit SHA'sına sabit, `permissions` iş başına en dar, secret'lar yalnızca environment'ta ve yalnızca gereken adımda. Doğrulama: `actionlint` ve workflow'u tenant listesine bağlayan Vitest testi.
4. **Doküman:** `docs/tenant-onboarding.md` adımları "[Script]" olarak kısalır, elle kalanlar listelenir; mimari, wiki (`tenancy.md`, `open-questions.md`, `log.md`).
