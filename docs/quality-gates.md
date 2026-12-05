# Quality gates

Every change passes the same gates before it is merged. Work merged before a gate existed is reviewed retroactively
and its findings are fixed as normal issues (#137, UX audit #118–#131). The target, in the owner's words: an engineer from Apple,
Microsoft or Meta reviewing this code or using this product should find it clear, conventional and well made.
Simple is fine; sloppy is not. Source: `knowledge/raw/2026-12-05-quality-gates-and-english.md`.

| Gate | What | Runs | Blocking |
|---|---|---|---|
| G0 Automated | format, lint, typecheck, Vitest, build, secret scan, JS budget, Playwright + axe, pgTAP, Edge Functions (`pnpm check:functions`: `deno fmt`, `deno lint`, `deno check` with pinned imports and `deno.lock`) | CI on every PR | Yes |
| G1 Language | English-only for everything code-related | CI (`pnpm check:language`) + G2 reviewers | Yes |
| G2 Engineering review panel | design, readability, tests, security, database | Before merge, per PR | Yes |
| G3 UX review panel | usability, visual/interaction quality, accessibility | Before merge, PRs that change UI | Yes |

## G1 Language

Everything code-related is **English**: identifiers, comments, test names (Vitest, Playwright, pgTAP), SQL (names,
comments, raised messages), commit messages, PR and issue text, technical docs (`docs/`, `knowledge/wiki/`, READMEs,
skills, agent definitions).

Turkish is product content and stays where users see it:
- i18n dictionaries (`packages/i18n/src/locales/tr.json`, `features/*.tr.json`);
- tenant data (`tenants/<slug>/tenant.json`, assets) and database content (dish names, notes);
- user-facing URL paths and query parameters (`/calisanlar`, `?firma=`), defined once as constants;
- string literals that assert Turkish UI text in e2e tests, and fixtures that exercise Turkish normalization;
- immutable sources in `knowledge/raw/` (quoted verbatim, with an English summary);
- e-mail templates sent to users (`supabase/templates/`).

User-facing error text lives in dictionaries; the database raises English messages with a stable `hint` code that the
UI maps to a dictionary key. Applied migrations are never edited; Turkish left in older code is translated by separate
sweep issues, never mixed into feature PRs.

`pnpm check:language [--base <ref>]` flags Turkish-specific letters added since `<ref>` in comments, identifiers, test
titles and docs. It is a safety net: ASCII-only Turkish words pass it, so G2 reviewers check the rest. A line that must
contain such letters for a reason (e.g. this tool's own fixtures) carries `language-check: allow`. PRs opened before
the gate carry the `pre-language-gate` label and are exempt from the CI step.

## Panels

Reviewer definitions live in `.claude/agents/`. Each one is grounded in a published source and must cite it.

| Panel | Reviewer | Persona and source | When |
|---|---|---|---|
| Engineering | `eng-code-review` | Google eng-practices code review, readability | Every PR |
| Engineering | `eng-security` | Microsoft SDL, OWASP ASVS, Supabase security | Auth, RLS/functions, secrets, storage, headers, Edge Functions, CI, personal data |
| Engineering | `eng-database` | PostgreSQL and Supabase guidance | Anything under `supabase/` |
| UX | `ux-apple-hig` | Apple HIG and Liquid Glass | Any UI change |
| UX | `ux-google-material` | Material 3 foundations, web.dev | Any UI change |
| UX | `ux-nng-usability` | NN/g 10 heuristics, severity ratings | Any UI change |
| UX | `ux-stripe-admin` | Stripe Dashboard patterns | Changes in `apps/admin` |
| UX | `ux-accessibility` | WCAG 2.2 AA, Apple Accessibility | Any UI change |

Reviewers run in parallel and independently (they do not see each other's reports). The author's session (the
"chair") consolidates the reports, de-duplicates, and decides.

### Inputs
- Engineering: the PR diff (`git diff origin/main...HEAD`), the issue and its acceptance criteria, CI results.
- UX: screenshots at desktop (1280 px) and mobile (390 px) from `scripts/dev/ux-shots.sh` (written to `.ux-shots/`),
  the changed source, the issue, `docs/design.md`, and the matching artboards of the design canvas (the visual source
  of truth, `docs/design.md` › Design canvas). A UI PR that changes a flow must update its artboards; a mismatch
  between screenshot and artboard is a finding. Every UI PR keeps a "screenshots" e2e test per screen so the
  panel always has current images, including empty, error and dialog states.

## Severity scale

Mapped from NN/g severity ratings (frequency × impact × persistence) and WCAG conformance.

| Severity | NN/g | Meaning | Merge rule |
|---|---|---|---|
| **blocker** | 4 | Breaks a core task, loses or leaks data, security hole, WCAG A/AA failure on a core task | Must be fixed in the PR |
| **major** | 3 | Significant friction or a clear guideline violation users will hit regularly; WCAG A/AA failure on a secondary task | Fixed in the PR, or the owner waives it explicitly (recorded in the PR) |
| **minor** | 2 | Real but low-frequency or easy-to-overcome problem | Tracked as an issue; may merge |
| **polish** | 1 | Cosmetic or taste | Optional |

Pass rule: **no open blocker, no open major** (unless waived by the owner), all minors filed as issues.

## Reviewer report

Every reviewer answers in exactly this shape (English):

```markdown
### <reviewer name> — <PASS | PASS WITH MINORS | CHANGES REQUIRED>

Scope: <what was reviewed: PR/branch, screens, widths>

| # | Severity | Where | Finding | Rule (source) | Recommendation |
|---|---|---|---|---|---|
| 1 | major | admin/mobile weeklyMenu--x.png; `apps/admin/src/features/weeklyMenu/DayColumn.tsx:88` | What is wrong and who it hurts | HIG Accessibility: hit targets ≥ 44 pt (link) | Concrete fix using existing tokens/components |

Strengths: <one to three bullets>
```

`CHANGES REQUIRED` if any blocker or major; `PASS WITH MINORS` if only minor/polish; `PASS` otherwise.

## Recording
The chair posts one PR comment titled **Quality gate report** with: G0 status, the consolidated findings table
(reviewer, severity, finding, resolution: fixed in `<sha>` / waived by owner / issue #n), and the final verdict. Fixes
for blockers and majors go into the same PR and are re-reviewed by the reviewer who raised them.

## Running the panels
See the `code-review` and `ux-review` skills in `.claude/skills/`. In short:
1. G0 green locally.
2. Engineering: spawn the applicable `eng-*` reviewers with the PR number, issue and diff range.
3. UX: `TENANT=aroma-yemek scripts/dev/ux-shots.sh admin menu`, then spawn the applicable `ux-*` reviewers with the
   screenshot list and changed files.
4. Consolidate, fix, re-review, post the report, merge.
