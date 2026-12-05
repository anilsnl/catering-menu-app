---
name: code-review
description: Use before merging any pull request in this repo, or when asked to review code. Runs the engineering review panel (eng-code-review always; eng-security and eng-database when the change touches their areas) and records the result in the PR's quality gate report.
---

# Engineering review panel (gates G1 and G2)

Reference: `docs/quality-gates.md`.

1. **G0 and G1 first.** CI green (or the same checks locally) and `pnpm check:language` clean. The language check
   only sees Turkish-specific letters; reviewers check the rest.
2. **Pick reviewers.**
   - `eng-code-review`: every PR.
   - `eng-security`: authentication, RLS or `security definer` functions, secrets, Storage, headers/CSP, Edge
     Functions, `.github/workflows`, personal data (employees, phone digits, sessions).
   - `eng-database`: anything under `supabase/`.
3. **Run them in parallel and independently** (one subagent each; agent type = reviewer name if loaded, otherwise a
   general-purpose agent told to read `.claude/agents/<reviewer>.md` and act as it). Give each the PR and issue
   numbers, the diff range (`origin/main...HEAD`), the acceptance criteria and the CI result. Reviewers are read-only
   and write their report in the "Reviewer report" format.
4. **Consolidate and act** as the chair: de-duplicate, verify disputed findings yourself, fix blockers and majors in
   the PR and have the raising reviewer re-check, file minors as issues, ask the owner for any waiver.
5. **Record** the "Quality gate report" comment on the PR.

Self-review checklist before spawning reviewers (catches most findings cheaply):

- The diff does one thing; no drive-by refactors or unrelated formatting.
- Names and comments are English, clear and consistent; comments say why.
- Tests fail when the code breaks (one mutation tried); tests are independent of seed data and the current date.
- No `any`, unchecked non-null assertions, or swallowed errors; every Postgres `hint` the UI can receive is mapped.
- Docs, wiki and `database.types.ts` updated with the behaviour.
