#!/usr/bin/env bash
# Lance les migrations et les tests RLS sur une base Postgres locale jetable.
# Usage : DATABASE_URL=postgres://... ./supabase/tests/run.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="${DATABASE_URL:?DATABASE_URL requis}"
psql "$DB" -q -v ON_ERROR_STOP=1 -c 'drop schema if exists public cascade; drop schema if exists private cascade; create schema public;'
psql "$DB" -q -v ON_ERROR_STOP=1 -f "$DIR/tests/auth_stub.sql"
for f in "$DIR"/migrations/*.sql; do psql "$DB" -q -v ON_ERROR_STOP=1 -f "$f"; done
for t in rls_test shifts_test cuves_test tableau_test; do psql "$DB" -q -v ON_ERROR_STOP=1 -f "$DIR/tests/$t.sql"; done
