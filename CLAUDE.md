# CLAUDE.md

Catering firmaları için tenant başına kurulan menü seçim sistemi. Önce `README.md` ve `knowledge/wiki/index.md` dosyalarını oku.

## Çalışma şekli

- **Superpowers** bu projede açık (`.claude/settings.json`). Kod öncesi akış: `brainstorming` → `writing-plans` → `executing-plans` / subagent-driven development. Yeni davranış TDD ile yazılır. Planlar `docs/plans/YYYY-MM-DD-<konu>.md` altında commit'lenir.
- **Issue odaklı.** Her iş bir GitHub issue'suna bağlıdır. Branch adı `<issue-no>-<kisa-ad>`, PR açıklaması `Closes #<no>` içerir. Bir issue'nun kabul kriterleri karşılanmadan "bitti" denmez.
- **Küçük PR.** Bir PR tek issue'yu kapatır; şema değişikliği ile ön yüz değişikliği mümkünse ayrı PR'lardır.

## Mimari kurallar (ayrıntı: docs/architecture.md, docs/adr/)

- Tenant başına ayrı kurulum; tenant'a özel her şey `tenants/<slug>/tenant.json`. Kodda tenant adı, domain ya da renk sabitlenmez.
- `apps/admin`, `apps/menu`: Vite + React + TS. `apps/landing`: Astro (statik). SSR yok (ADR 0001).
- Yetki RLS ve Postgres fonksiyonlarıyla veritabanında uygulanır. Ön yüzde gizlemek yetki değildir.
- Kapanış saati, kontenjan ve giriş deneme sınırı sunucuda kontrol edilir.
- Secret'lar yalnızca GitHub Environment `tenant-<slug>` içinde. Repoya, `tenant.json`'a ya da istemci bundle'ına service role key girmez.

## Çok dil

- Varsayılan `tr`, ikinci dil `en`. Desteklenen diller `tenant.json › i18n.locales`.
- Arayüzde sabit metin yazılmaz; her metin `packages/i18n` sözlüklerinden gelir (`tr.json` kaynak, `en.json` çeviri).
- Ekrana özel metinler `packages/i18n/src/locales/features/<uygulama>-<özellik>.<dil>.json` dosyalarına yazılır (`admin-dishes.tr.json`, `menu-…`); ana sözlüğe birleşir, anahtar ezemez; böylece ekranlar paralel geliştirilir. Önek dosyanın hangi uygulamanın paketine gireceğini belirler: admin metinleri telefondaki menü paketine girmez.
- Çevrilebilir içerik (yemek adı/açıklaması, paket adı, landing metinleri) `jsonb` `*_i18n` kolonlarında tutulur ve varsayılan dile düşer.
- Tarih, saat ve sayılar `Intl` ile tenant'ın `timezone` değerine göre biçimlenir.

## Yeni admin ekranı

`apps/admin/src/features/<navKey>/Page.tsx` (varsayılan dışa aktarım) eklenince `navigation.ts`'teki bölümün sayfası olur; `App.tsx`'e dokunulmaz. Ekrana özel bileşenler aynı klasörde; birden fazla ekranda gerekirse `packages/ui`'ya taşınır. Tarayıcı testleri `apps/admin/e2e/<navKey>.spec.ts`; Supabase taklidi testin kendi `page.route` kayıtlarıyla genişletilir (sonra kaydedilen önce eşleşir).

## Tasarım

Liquid Glass, koyu mod (docs/design.md). Token'lar `packages/ui/src/tokens.css`. Yeni bileşen yazmadan önce `packages/ui`'ya bak. Kontrast en az 4.5:1, dokunma alanı en az 44 px.

## Komutlar

Node 22, pnpm 9 (`corepack enable`).

| Komut | Ne yapar |
|---|---|
| `pnpm i` | Bağımlılıklar |
| `TENANT=aroma-yemek pnpm dev --filter @cma/admin` | Admin, http://localhost:5173 (`@cma/menu` → 5174, `@cma/landing` → 4321). `TENANT` zorunlu |
| `TENANT=aroma-yemek pnpm build` | Üç uygulamanın build'i (Turbo); `TENANT` zorunlu |
| `pnpm tenant:validate` | Tüm `tenants/*/tenant.json` doğrulaması (`--strict`: eksik marka dosyası da hata) |
| `pnpm check:bundle` | `apps/*/dist` içinde secret izi taraması |
| `pnpm check:budget` | İlk yük JS boyutu (gzip) uygulamanın bütçesinde mi (`package.json › cma.jsBudgetKb`) |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |
| `pnpm typecheck` | Tüm paketlerde `tsc`, landing'de `astro check` |
| `pnpm test` | Vitest (paket testleri, tenant şeması, çeviri anahtarları) |
| `pnpm test:e2e` | Tarayıcı testleri: bileşenler ve uygulamalar (Playwright + axe, kurulu Chrome, Supabase taklit) |
| `pnpm test:ui` | Yalnızca bileşen testleri |
| `pnpm ui:preview` | Bileşen önizleme sayfası, http://localhost:6106 |
| `npx supabase start` / `npx supabase db reset` | Yerel Supabase (Docker gerekir); ayar `supabase/config.jsonc` |

Paketler kaynak olarak (`src/index.ts`) tüketilir, ayrı build adımı yoktur. TypeScript 5.9'da tutuluyor; TS 7'ye geçiş typescript-eslint ve astro check desteği netleşince.

## LLM Wiki (proje bilgi tabanı)

Karpathy'nin "LLM Wiki" deseni. Amaç: kararlar, müşteri istekleri ve alan bilgisi her oturumda baştan keşfedilmesin; bir kez işlenip güncel tutulsun.

- `knowledge/raw/`: **Değişmez kaynaklar.** Müşteri istekleri, toplantı notları, teklif metni, dış dokümanlardan alıntılar. Dosya adı `YYYY-MM-DD-<konu>.md`. Düzenlenmez, yalnızca yenisi eklenir.
- `knowledge/wiki/`: **LLM'in yazdığı ve bakımını yaptığı sayfalar.** `index.md` (tüm sayfaların bir satırlık özeti), `log.md` (yapılan her işlemin tarihli kaydı), `overview.md`, kavram ve varlık sayfaları, `open-questions.md`.

İşlemler:

1. **Ingest**: `raw/`'a yeni kaynak gelince oku, ilgili wiki sayfalarını güncelle ya da oluştur, çelişkileri `open-questions.md`'ye yaz, `index.md` ve `log.md`'yi güncelle.
2. **Query**: Proje hakkındaki bir soruyu önce wiki'den cevapla, kaynağı sayfa olarak göster. Kalıcı değeri olan cevabı kullanıcıya sorarak yeni sayfa yap.
3. **Lint**: Her milestone sonunda kopuk linkleri, eskimiş bilgileri (koddan farklı olanları) ve cevapsız soruları tara; düzelt ve `log.md`'ye yaz.

Kod değişikliği wiki'deki bir bilgiyi eskitiyorsa, aynı PR'da wiki de güncellenir.
