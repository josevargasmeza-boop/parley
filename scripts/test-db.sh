#!/usr/bin/env bash
# Applies all migrations to a throw-away database on a plain Postgres 15+/16
# server (with a small Supabase shim) and runs the RLS test suite.
#
#   DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db
set -euo pipefail

ADMIN_URL="${DATABASE_URL:-postgres://postgres@localhost:5432/postgres}"
DB_NAME="parley_test_$$"
DIR="$(cd "$(dirname "$0")/.." && pwd)"

psql "$ADMIN_URL" -qX -v ON_ERROR_STOP=1 -c "create database $DB_NAME" >/dev/null
trap 'psql "$ADMIN_URL" -qX -c "drop database if exists $DB_NAME" >/dev/null' EXIT

TEST_URL="${ADMIN_URL%/*}/$DB_NAME"

psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f "$DIR/supabase/tests/supabase_shim.sql" >/dev/null
for f in "$DIR"/supabase/migrations/*.sql; do
  echo "→ applying $(basename "$f")"
  psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done

echo "→ running RLS tests"
psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f "$DIR/supabase/tests/rls_test.sql" 2>&1 >/dev/null | sed "s/^psql:[^:]*:[0-9]*: NOTICE:  /  /"
echo "✓ All database tests passed."
