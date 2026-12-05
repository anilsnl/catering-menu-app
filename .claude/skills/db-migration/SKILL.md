---
name: db-migration
description: Use when a change needs a database migration, a new or changed SQL function, trigger or RLS policy, or a pgTAP test in this repo (supabase/). Covers test-first pgTAP, project SQL conventions, running tests with or without Docker, applying to the remote Supabase project and matching the migration version.
---

# Database migration

## 1. Write the pgTAP test first

`supabase/tests/database/<name>.test.sql`:

```sql
-- #<issue> <What the rule is, one line>.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(<n>);
-- fixtures with fixed UUIDs (00000000-0000-0000-0000-0000000000a1 ...), slugs prefixed "test-"
set local role authenticated;
set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}';
select throws_ok($$<sql>$$, 'P0001', '<English message>', '<what is rejected>');
select lives_ok($$<sql>$$, '<what is allowed>');
select results_eq($$<query>$$, $$values (...)$$, '<expectation>');
select * from finish();
rollback;
```

Rules:

- Cover every role that matters: `anon`, catering admin, firm admin (own vs other firm), an account without a role,
  maintenance (`postgres` with the bypass GUC). Include negative cases.
- **Seed-independent**: CI runs on a seeded database (`supabase/seed.sql`). Scope assertions to the test's own rows
  (e.g. `where firm_id in (<test firms>)`) and use names that do not exist in the seed.
- **Date-independent**: derive dates from `now() at time zone 'Europe/Istanbul'` (today, this week's Monday) instead
  of hard-coding days that will become past.
- Check the `hint` code too when the UI depends on it (`get stacked diagnostics v = pg_exception_hint` in a `do`
  block writing to a temp table granted to `public`).
- Run it and see it fail before writing the migration.

## 2. Write the migration

`supabase/migrations/<YYYYMMDDHHMMSS>_<snake_name>.sql`, English only (names, comments, messages). Start with a
comment block: issue number, the rule, why. Conventions used across the schema:

- Functions `set search_path = ''` and schema-qualify everything (`public.`, `app.`, `auth.`).
- `security invoker` by default. `security definer` only with an explicit scope check (catering admin via
  `app.is_catering_admin()`, firm scope via `app.firm_ids()`), and `revoke execute ... from public, anon`.
- Business-rule errors: `raise exception '<English message>' using errcode = 'P0001', hint = '<snake_hint>'`. Add the
  hint to `dbErrorHints` in `packages/supabase/src/index.ts` and map it to a dictionary key in the screen.
- Locks and invariants live in `before` triggers (`security invoker` so `current_user` is the caller). Maintenance
  bypass pattern: a function `app.<thing>_bypassed()` returning
  `current_setting('app.bypass_<thing>', true) = 'on' and current_user in ('postgres','service_role','supabase_admin')`.
- "Today" and deadlines use the tenant time zone: `(now() at time zone (select timezone from public.tenant_settings where id))::date`.
- Audit: settings tables already have `app.audit_settings()` triggers; new settings columns get added there.
- RLS policies use initplans (`(select auth.uid())`, `(select app.is_catering_admin())`) and indexed columns.
- Never edit a migration that is already applied (in `supabase_migrations.schema_migrations` remotely). Fix forward.

Update `packages/supabase/src/database.types.ts` by hand for new tables, columns and RPCs (keep alphabetical order).

## 3. Run the tests

- With Docker: `npx supabase start` then `npx supabase test db`.
- Without Docker (e.g. cloud sessions): `scripts/dev/pg-standin/check.sh <db-name> [pattern]` against a plain
  PostgreSQL 16 (instructions in the script header). It applies all migrations plus the seed and runs the shim.
  `firm_delivery`, `firm_short_code`, `retention` only pass in CI.
- For queries over tables that can grow (employees, selections), check `explain analyze` with a few thousand rows.

## 4. Ship

1. Open the PR (see `pr-workflow`). CI's "pgTAP" job is the source of truth.
2. When CI is green, apply to the remote project (Supabase MCP `apply_migration` with the same SQL and the
   snake_case name). If the approval times out, do not retry in the same turn.
3. Read the version the server assigned: `select version from supabase_migrations.schema_migrations where name = '<name>'`.
4. Verify the function bodies match: `md5(prosrc)` remote vs a local database with the same migrations.
5. Rename the file to `<remote-version>_<name>.sql` (`git mv`), update references (`grep -rl <old-name>`), commit
   ("#<issue> Match migration version to the remote project (<version>)"), push, wait for CI, merge.
6. Never apply migrations from subagents; the main session does it.
