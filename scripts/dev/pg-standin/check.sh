#!/usr/bin/env bash
# Applies every migration plus supabase/seed.sql to a fresh database on a plain PostgreSQL 16 and runs the pgTAP
# files with the minimal shim. For sessions without Docker; CI (`supabase test db`) remains the source of truth.
#
# Usage: scripts/dev/pg-standin/check.sh <database-name> [test-file-pattern]
# Env:   PGHOST, PGPORT, PGUSER (a superuser), as for psql.
#
# Starting a throwaway server (Debian/Ubuntu paths):
#   mkdir -p /tmp/pg && chown postgres /tmp/pg
#   su postgres -c "/usr/lib/postgresql/16/bin/initdb -D /tmp/pg/data"
#   su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pg/data -o '-p 55470 -k /tmp/pg' -l /tmp/pg/log start"
#   export PGHOST=/tmp/pg PGPORT=55470 PGUSER=postgres
#
# Known stand-in gaps (pass in CI): firm_delivery (has_column), firm_short_code (col_not_null), retention (cron.job).
set -uo pipefail

db="${1:?database name required}"
pattern="${2:-*}"
root="$(git rev-parse --show-toplevel)"
here="$root/scripts/dev/pg-standin"
psql_q=(psql -v ON_ERROR_STOP=1 -q)

psql -q -c "drop database if exists $db" -c "create database $db" || exit 1
grep -v "^create role" "$here/supabase-stub.sql" | "${psql_q[@]}" -d "$db" -f - >/dev/null 2>&1 \
  || "${psql_q[@]}" -d "$db" -f "$here/supabase-stub.sql" >/dev/null || exit 1
for f in "$root"/supabase/migrations/*.sql; do
  sed -E '/create extension if not exists pg_cron/d' "$f" | "${psql_q[@]}" -d "$db" -f - >/dev/null \
    || { echo "MIGRATION FAILED: $(basename "$f")"; exit 1; }
done
echo "migrations: $(ls "$root"/supabase/migrations/*.sql | wc -l)"
if [ -f "$root/supabase/seed.sql" ]; then
  "${psql_q[@]}" -d "$db" -f "$root/supabase/seed.sql" >/dev/null 2>&1 || echo "SEED FAILED"
fi
"${psql_q[@]}" -d "$db" -f "$here/pgtap-shim.sql" >/dev/null

failed=0
for f in "$root"/supabase/tests/database/$pattern.test.sql; do
  result=$(sed -E '/create extension if not exists pgtap/d' "$f" \
    | psql -q -t -A -d "$db" -f - 2>&1 | grep -E "ERROR|tests," | head -2 | tr '\n' ' ')
  psql -q -d "$db" -c "truncate extensions._tap"
  echo "$(basename "$f"): ${result:0:160}"
  [[ "$result" == *" 0 failed"* ]] || failed=1
done
exit $failed
