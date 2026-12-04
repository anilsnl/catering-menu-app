# Plan — Tenant yapılandırması (#2)

Amaç: her build `TENANT=<slug>` ile hangi müşteri için yapıldığını bilsin; tenant'a özel hiçbir değer kodda kalmasın.

1. **`@cma/config` (TDD):**
   - Şema: `locales` tekil, `timezone` geçerli IANA adı, marka dosya yolları tenant klasörünün içinde, `anonKey` secret olamaz (`sb_secret_…`, `service_role` JWT). JSON şemasıyla alan uyumu testle korunur.
   - `TenantConfigError`: hata mesajı dosyayı ve alanı söyler (`domains.root: …`).
   - `resolveTenantSlug(env, repoRoot)`: `TENANT` yoksa ya da klasör yoksa mevcut tenant'ları listeleyen hata.
   - `toPublicTenant()`: istemciye giden alanlar yalnızca ad, diller, saat dilimi, domain'ler, marka (yollar `/tenant/...` URL'sine çevrilir) ve `supabase.url` + `supabase.anonKey`.
   - `accentCss()`: `--accent` ve kontrasta göre `--on-accent`.
   - `findSecrets()`: `service_role`, `sb_secret_`, rolü `service_role` olan JWT.
2. **Vite eklentisi (`@cma/config/vite`):** `virtual:tenant` modülü; `index.html`'e başlık, favicon, `lang` ve `--accent`; build'de marka dosyalarını `dist/tenant/` altına kopyalar, dev'de aynı yoldan sunar; çıktıda secret izi bulursa build'i durdurur.
3. **Astro entegrasyonu (`@cma/config/astro`):** aynı `loadTenant`; `i18n.locales` ve `defaultLocale` tenant'tan; marka dosyaları ve secret taraması `astro:build:done`'da. `astro check` (sync) `TENANT` istemez.
4. **Script'ler:** `pnpm tenant:validate` (tüm tenant'lar, eksik marka dosyası uyarı; `--strict` ile hata), `pnpm check:bundle` (dist'te secret taraması).
5. **Kontrol testi:** uygulama kodunda (`apps/*`, `packages/*/src`) tenant adı, domain, Supabase değerleri ve (uygulamalarda) vurgu rengi geçmez.
6. **Turbo/CI:** `TENANT` build ve dev görevlerinin env'i, `tenants/**` girdisi; ci.yml build adımına `TENANT: aroma-yemek`.
7. **Doküman:** `docs/tenant-onboarding.md`, wiki `tenancy.md` ve `log.md`.
