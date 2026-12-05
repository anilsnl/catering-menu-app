---
name: pr-workflow
description: Use when starting work on an issue, committing, opening or updating a pull request, checking CI, resolving conflicts with main, or merging in this repo. Covers branch naming, English commit and PR text, the REST-only GitHub API, conflict policy for wiki files, migration ordering and the merge procedure.
---

# Issue → PR → merge

## Start

- Every change has a GitHub issue with acceptance criteria. Create one if missing
  (`gh api repos/<owner>/<repo>/issues -f title=... -F body=@file.md`), English text.
- Branch from fresh `main`: `<issue-no>-<short-english-name>`. Parallel work uses separate `git worktree`s.
- Plan non-trivial work in `docs/plans/YYYY-MM-DD-<topic>.md` (Superpowers `writing-plans`).

## Commit

- Small, focused commits; English subject starting with `#<issue>`; body says why. End every message with the
  attribution lines required by the session (e.g. `Co-Authored-By: ...` and `Claude-Session: ...`).
- `git status` before `git add`: no `test-results/`, `.ux-shots/`, `dist/`, secrets.
- Never force-push, never rewrite pushed history, never delete branches from a session (the proxy refuses; the
  repository deletes merged head branches automatically).

## Pull request

- GitHub GraphQL is unavailable here; use REST:
  `gh api repos/<owner>/<repo>/pulls -f title='…' -f head=<branch> -f base=main -F body=@/tmp/pr.md`.
- Body (English): `Closes #<n>` (or `Refs #<n>` with what is missing), "What changed", "Acceptance criteria" (honest
  checkboxes and how each was verified), "Tests", "Database" (migrations and whether they are applied remotely).
  End with the session's PR attribution lines.
- One issue per PR; schema and UI in separate PRs when possible.
- CI: `scripts/dev/pr-checks.sh <pr>...` (head SHA, mergeable state, check runs). Wait for both jobs.

## Quality gates

Run the `code-review` skill for every PR and the `ux-review` skill for UI changes; post the "Quality gate report"
comment (`docs/quality-gates.md`). No open blocker/major at merge.

## Conflicts with main

- Merge `origin/main` into the branch (no rebase).
- `knowledge/wiki/log.md` merges with the union driver (`.gitattributes`); both entries stay.
- `knowledge/wiki/open-questions.md`: `scripts/dev/merge-open-questions.py knowledge/wiki/open-questions.md`
  renumbers the other side's rows.
- Lists such as `dbErrorHints` in `packages/supabase/src/index.ts`: keep both sides' entries.
- Re-run the affected checks after resolving.

## Merge

1. CI green, gates passed, migrations applied remotely and renamed to the remote version first (`db-migration`).
2. Merge with a merge commit, pinned to the reviewed head:
   `gh api -X PUT repos/<owner>/<repo>/pulls/<n>/merge -f merge_method=merge -f sha=<head-sha> -f commit_title="Merge pull request #<n> from <owner>/<branch>"`.
3. If GitHub reports a conflict, merge locally in a clean worktree of `main`
   (`git merge --no-ff origin/<branch>`), resolve as above, push `main`; GitHub marks the PR merged.
4. Close the loop: issue closed by `Closes #n` (or close with an evidence comment), wiki `log.md` entry, follow-up
   issues for anything deferred.

## Order when several PRs touch the database

Apply and merge migrations in timestamp order. A branch whose migration was created earlier but applied later is
renamed to the later remote version, so the files stay in the order the remote database applied them.
