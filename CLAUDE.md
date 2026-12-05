# CLAUDE.md

Menu-selection system for catering companies, deployed once per tenant. Read `README.md` and
`knowledge/wiki/index.md` first.

## Working agreement

- **Language: English for everything code-related** (identifiers, comments, tests, SQL, commits, PRs, issues,
  technical docs). Turkish only as product content: i18n dictionaries, tenant data, user-facing URL paths and
  e2e assertions on Turkish UI text. Details and the CI check: `docs/quality-gates.md` › G1.
- **Quality gates** (`docs/quality-gates.md`): automated checks, language, the engineering review panel and, for UI
  changes, the UX review panel. Reviewer definitions are in `.claude/agents/`. A PR merges with no open blocker or
  major finding.
- **Superpowers** is enabled (`.claude/settings.json`). Before code: `brainstorming` → `writing-plans` →
  `executing-plans` / subagent-driven development. New behaviour is written test-first (TDD). Plans are committed under
  `docs/plans/YYYY-MM-DD-<topic>.md`.
- **Issue-driven.** Every change is tied to a GitHub issue. Branch name `<issue-no>-<short-name>` (English), PR body
  contains `Closes #<no>`. An issue is not "done" until its acceptance criteria are met.
- **Small PRs.** One PR closes one issue; schema changes and UI changes go in separate PRs when possible.

## Project skills (`.claude/skills/`)

Use them instead of rediscovering the workflow:

| Skill | When |
|---|---|
| `pr-workflow` | Starting an issue, committing, opening/updating a PR, CI, conflicts, merging |
| `db-migration` | Any change under `supabase/` (pgTAP first, conventions, stand-in without Docker, remote apply) |
| `admin-screen` | Building or changing a screen in `apps/admin` |
| `code-review` | Engineering review panel before every merge |
| `ux-review` | UX review panel before merging UI changes, or a UX audit |
| `wiki` | New requirements or decisions, questions about the project, stale docs |

Helper scripts live in `scripts/dev/` (`pr-checks.sh`, `ux-shots.sh`, `merge-open-questions.py`,
`pg-standin/check.sh`).

## Architecture rules (details: docs/architecture.md, docs/adr/)

- One deployment per tenant; everything tenant-specific lives in `tenants/<slug>/tenant.json`. Never hard-code a tenant
  name, domain or colour.
- `apps/admin`, `apps/menu`: Vite + React + TS. `apps/landing`: Astro (static). No SSR (ADR 0001).
- Authorization is enforced in the database with RLS and Postgres functions. Hiding something in the UI is not
  authorization.
- Cutoff time, quota and login attempt limits are checked on the server.
- Secrets live only in the GitHub Environment `tenant-<slug>`. The service role key never goes into the repo,
  `tenant.json` or a client bundle.
- Database errors carry a stable `hint` code; the UI maps it to a dictionary message. Messages raised in SQL are English.

## Internationalisation

- Default locale `tr`, second locale `en`. Supported locales: `tenant.json › i18n.locales`.
- No hard-coded UI text; every string comes from the `packages/i18n` dictionaries (`tr.json` is the source,
  `en.json` the translation).
- Screen-specific strings go into `packages/i18n/src/locales/features/<app>-<feature>.<lang>.json`
  (`admin-dishes.tr.json`, `menu-…`). They merge into the main dictionary and cannot override its keys, so screens can
  be built in parallel. The prefix decides which app bundle includes the file: admin strings never ship in the menu
  bundle on phones.
- Translatable content (dish name/description, package name, landing copy) is stored in `jsonb` `*_i18n` columns and
  falls back to the default locale.
- Dates, times and numbers are formatted with `Intl` in the tenant's `timezone`.

## New admin screen

Adding `apps/admin/src/features/<navKey>/Page.tsx` (default export) makes it the page for that section in
`navigation.ts`; `App.tsx` is not touched. Screen-specific components live in the same folder; move them to
`packages/ui` once more than one screen needs them. Browser tests go in `apps/admin/e2e/<navKey>.spec.ts`; extend the
Supabase mock with the test's own `page.route` handlers (the handler registered last matches first). Keep a
"screenshots" test per screen: the UX review panel works from it.

## Design

The Claude Design canvas is the visual source of truth (`docs/design.md` › Design canvas): every UI change updates its
artboards in the same issue. Liquid Glass, dark mode (`docs/design.md`). Tokens: `packages/ui/src/tokens.css`. Check `packages/ui` before writing a
new component. Contrast at least 4.5:1, touch targets at least 44 px.

## Commands

Node 22, pnpm 9 (`corepack enable`).

| Command | What it does |
|---|---|
| `pnpm i` | Install dependencies |
| `TENANT=aroma-yemek pnpm dev --filter @cma/admin` | Admin at http://localhost:5173 (`@cma/menu` → 5174, `@cma/landing` → 4321). `TENANT` is required |
| `TENANT=aroma-yemek pnpm build` | Build all three apps (Turbo); `TENANT` is required |
| `pnpm tenant:validate` | Validate every `tenants/*/tenant.json` (`--strict`: missing brand files are errors too) |
| `pnpm check:bundle` | Scan `apps/*/dist` for secrets |
| `pnpm check:budget` | Initial-load JS size (gzip) within each app's budget (`package.json › cma.jsBudgetKb`) |
| `pnpm check:language` | English-only gate for lines added since `origin/main` |
| `pnpm check:functions` | Edge Functions: `deno fmt --check`, `deno lint`, `deno check --frozen` per function; needs Deno from `.dvmrc` (`npm i -g deno@<version>`) |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |
| `pnpm typecheck` | `tsc` in every package, `astro check` in landing |
| `pnpm test` | Vitest (package tests, tenant schema, translation keys) |
| `pnpm test:e2e` | Browser tests for components and apps (Playwright + axe, installed Chrome, mocked Supabase) |
| `pnpm test:ui` | Component tests only |
| `pnpm ui:preview` | Component preview page at http://localhost:6106 |
| `scripts/dev/ux-shots.sh` | Screenshots for the UX review panel (into `.ux-shots/`) |
| `npx supabase start` / `npx supabase db reset` | Local Supabase (needs Docker); config in `supabase/config.jsonc` |

Packages are consumed as source (`src/index.ts`); there is no separate build step. TypeScript stays on 5.9; moving to
TS 7 waits for typescript-eslint and `astro check` support.

## LLM Wiki (project knowledge base)

Karpathy's "LLM Wiki" pattern: decisions, customer requests and domain knowledge are processed once and kept current
instead of being rediscovered every session.

- `knowledge/raw/`: **immutable sources.** Customer requests, meeting notes, the proposal, quotes from external
  documents. File name `YYYY-MM-DD-<topic>.md`. Never edited, only added. Turkish originals are quoted verbatim with an
  English summary.
- `knowledge/wiki/`: **pages written and maintained by the LLM**, in English: `index.md` (one-line summary of every
  page), `log.md` (dated log of every operation), `overview.md`, concept and entity pages, `open-questions.md`.

Operations:

1. **Ingest**: when a new source lands in `raw/`, read it, update or create the related wiki pages, record
   contradictions in `open-questions.md`, update `index.md` and `log.md`.
2. **Query**: answer project questions from the wiki first and cite the page. Turn answers with lasting value into new
   pages after asking the owner.
3. **Lint**: at the end of each milestone, look for broken links, stale facts (where the code differs) and unanswered
   questions; fix them and record it in `log.md`.

If a code change makes a wiki fact stale, update the wiki in the same PR.
