---
name: admin-screen
description: Use when building or changing a screen in apps/admin (a feature under apps/admin/src/features/<navKey>). Covers file layout, strings and dictionaries, data access and errors, accessibility and design rules, Playwright tests with mocked Supabase, screenshots for the UX panel, and the checks to run before a PR.
---

# Admin screen

## Design first

Find the screen's artboards on the design canvas (`docs/design.md` › Design canvas). New flows and states are drawn
there before they are built; small changes update the artboard in the same PR. Build to the artboard; if the build
must differ, update the artboard and say why in the PR.

## Layout

- `apps/admin/src/features/<navKey>/Page.tsx` (default export) becomes the page for the section with that key in
  `apps/admin/src/navigation.ts` (lazy-loaded via `features/registry.ts`). Do not touch `App.tsx`.
- Screen-only components, hooks, pure logic (`*.ts` with `*.test.ts`), `api.ts` (Supabase calls) and CSS live in the
  same folder. Move a component to `packages/ui` only when a second screen needs it; check `packages/ui/src/index.ts`
  and `packages/ui/preview/Preview.tsx` first.
- Shared admin helpers: `apps/admin/src/shared/` (`useText`, images, menu rules), `@cma/excel` for spreadsheets
  (always lazy-imported), `@cma/supabase` for types and `dbErrorHints`.

## Strings

- No literal UI text. Keys `admin.<feature>.*` in `packages/i18n/src/locales/features/admin-<feature>.tr.json`
  (source) and `.en.json` (translation). The `admin-` prefix keeps them out of the phone menu bundle; you cannot
  override main dictionary keys. Vitest checks that both locales have the same keys.
- Format dates, times, numbers with the `useText()` helpers (tenant time zone, `Intl`).
- Code, comments and test names in English; only dictionary values are Turkish.

## Data and errors

- All reads and writes through `apps/admin/src/supabase.ts`; RLS and functions enforce authorization. The UI only
  shapes the experience (hide what the role cannot do, but never rely on it).
- Map Postgres `hint` codes to dictionary keys in a small `errors.ts` with a unit test; unknown errors get a generic
  message. Optimistic updates roll back visibly on failure.
- URL state (filters, selected item, week, month) lives in query parameters so views survive reloads and can be
  shared. Parameter names are user-facing and stay Turkish (`?firma=`, `?hafta=`, `?ay=`), defined once as constants.

## Accessibility and design (CLAUDE.md, docs/design.md)

- Real `button`/`a`/`input`, visible labels, one `h1`, touch targets ≥ 44 px, contrast ≥ 4.5:1, visible focus,
  full keyboard use (keyboard alternative to drag and drop), no horizontal scroll at 390 px.
- Announce results with `role="status"`/`role="alert"`; dialogs and sheets (`GlassPanel`) restore focus.
- Colours and sizes from `packages/ui/src/tokens.css`; Liquid Glass only on the functional layer (bars, panels,
  sheets), not on content.

## Tests

- Pure logic: Vitest next to the code. Write it first.
- Behaviour: `apps/admin/e2e/<navKey>.spec.ts` with `import { test, expect, signInAs, SUPABASE } from "./fixtures.ts"`.
  Mock Supabase per test with `page.route(\`${SUPABASE}/rest/v1/<table>*\`, ...)` (the handler registered last
  matches first); distinguish GET/POST/PATCH/DELETE and assert request bodies and query strings.
- Every spec checks axe (`@cma/ui/e2e/axe`), no horizontal scroll at 390 px, and no CSP violations (the fixture
  fails the test on any).
- Keep one test titled "screenshots" that saves the main states (list, detail, dialog, empty, error) with
  `page.screenshot({ path: info.outputPath("<state>.png"), fullPage: true, animations: "disabled" })`. The UX review
  panel works from these (`scripts/dev/ux-shots.sh`). Look at them yourself with `Read`.
- Run: `cd apps/admin && LANG=C.UTF-8 E2E_PORT=<free port> npx playwright test e2e/<navKey>.spec.ts`.
- Prove one test catches a bug: break the code on purpose, see it fail, revert.

## Before the PR

`pnpm format && pnpm lint && pnpm typecheck && pnpm test && TENANT=aroma-yemek pnpm build && pnpm check:bundle &&
pnpm check:budget && pnpm check:language`, the affected e2e specs (desktop and mobile projects), then the quality
gates (`code-review`, `ux-review` skills). Update `docs/architecture.md` (admin section) and the wiki log.
