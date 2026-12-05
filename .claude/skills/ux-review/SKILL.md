---
name: ux-review
description: Use before merging any change to apps/menu, apps/admin, apps/landing or packages/ui, or when asked for a UX/UI/accessibility audit. Runs the UX review panel (Apple HIG, Google Material, NN/g usability, Stripe admin, accessibility reviewers in .claude/agents) on fresh screenshots and consolidates the findings into the PR's quality gate report.
---

# UX review panel (gate G3)

Reference: `docs/quality-gates.md` (routing, severity scale, report format, pass rule).

0. **Design canvas.** The changed flows must exist on the design canvas (`docs/design.md` › Design canvas). If they
   do not, update the artboards first (Design type instructions via the artifact tools), or record why not.
1. **Screenshots.** Make sure every changed screen has an up-to-date "screenshots" e2e test covering its main states
   (list, detail, dialog/sheet, empty, error, both locales if copy changed). Then:
   `TENANT=aroma-yemek E2E_PORT=<free port> scripts/dev/ux-shots.sh admin menu` (add `ui` for component changes).
   Output: `.ux-shots/<app>/<desktop|mobile>/*.png` (1280 px and 390 px).
2. **Pick reviewers.** Always `ux-apple-hig`, `ux-google-material`, `ux-nng-usability`, `ux-accessibility`; add
   `ux-stripe-admin` for `apps/admin`. Small copy-only or token-only changes may use a subset; say which and why in
   the report.
3. **Run them in parallel and independently.** Spawn one subagent per reviewer (agent type = reviewer name if the
   session has the project agents loaded; otherwise a general-purpose agent told to read
   `.claude/agents/<reviewer>.md` and act as it). Give each: the PR/issue, the changed files
   (`git diff --stat origin/main...HEAD`), the screenshot list, the matching artboard paths on the design canvas
   (local copies via the artifact `read_file` tool), the users and tasks affected, and the instruction to
   write its report in the "Reviewer report" format to a file and reply with the verdict and counts only.
   Reviewers are read-only: no edits, commits, builds or browsers.
4. **Consolidate** as the chair: merge duplicates (keep the highest severity and all sources), drop findings without
   a source or evidence, and check disputed ones against the screenshot/source yourself.
5. **Act.** Fix blockers and majors in the same PR (re-run the screenshots and the reviewer who raised them), or ask
   the owner for an explicit waiver. File minors as issues (label `ux`), with the reviewer's evidence and source.
6. **Record** the "Quality gate report" comment on the PR (`docs/quality-gates.md` › Recording).

For a full-product audit (no PR): same steps on `main`; each finding becomes an issue, grouped by screen.
