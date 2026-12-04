# Plan — Monorepo iskeleti (#1)

## Hedef
Temiz klonda `pnpm i && pnpm build` hatasız; üç uygulama `dev` ile açılır; lint, typecheck, test kökte çalışır.

## Adımlar
1. Kök: pnpm workspaces, Turborepo (`build`, `typecheck`, `dev`), `tsconfig.base.json` (strict), ESLint flat config + Prettier, Vitest.
2. `apps/admin`, `apps/menu`: Vite + React 19 + TS, `@cma/ui/tokens.css` global yüklenir.
3. `apps/landing`: Astro statik, i18n yönlendirme (`/`, `/en/`).
4. Paketler: `@cma/ui` (GlassCard + token'lar), `@cma/i18n` (TR/EN sözlük, geçici `t()`), `@cma/config` (zod tenant şeması + `loadTenant`), `@cma/supabase` (tip yer tutucu).
5. `supabase init` (CLI v3 → `config.jsonc`).
6. Testler: tüm tenant'lar şemaya uyar; `en.json` `tr.json`'daki tüm anahtarları içerir.
7. CLAUDE.md komutları, wiki kaydı.

## Kapsam dışı
Tenant'ın build'e enjeksiyonu (#2), i18next (#3), bileşen kütüphanesi (#4), CI workflow'u (#9).
