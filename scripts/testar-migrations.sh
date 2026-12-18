#!/usr/bin/env bash
# Aplica as migrations do PMO sobre um esboço do comercial num Postgres local e roda os testes.
# Uso: PGHOST=/tmp PGPORT=5499 PGUSER=postgres scripts/testar-migrations.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-pmo_teste}
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/tests/stub_comercial.sql
for f in supabase/migrations/*.sql; do
  echo "→ $f"
  psql -q -v ON_ERROR_STOP=1 -d $DB -1 -f "$f"
done
[ "${SEM_TESTES:-}" = 1 ] && { echo "ok (sem testes)"; exit 0; }
echo "→ testes"
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/tests/testes_pmo.sql
echo "ok"
