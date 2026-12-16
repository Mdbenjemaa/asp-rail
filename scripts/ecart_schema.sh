#!/bin/bash
# Compare le schéma de la base en production avec celui recréé depuis supabase/migrations.
# Un écart veut dire qu'un changement a été fait sur la production sans migration dans le dépôt (ou l'inverse).
#
#   PROD_DB_URL='postgresql://…' bash scripts/ecart_schema.sh
#
# PROD_DB_URL : chaîne de connexion de la production (tableau de bord Supabase › Connect). La requête est en
# lecture seule. Lance d'abord scripts/tester_base.sh, qui écrit l'empreinte locale.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCALE="$ROOT/supabase/.empreinte-locale.txt"
: "${PROD_DB_URL:?Donne PROD_DB_URL (chaîne de connexion de la production)}"
[ -s "$LOCALE" ] || { echo "Lance d'abord scripts/tester_base.sh"; exit 1; }
PROD="$(mktemp)"
PGOPTIONS='-c default_transaction_read_only=on' psql "$PROD_DB_URL" -qAt -v ON_ERROR_STOP=1 \
  -f "$ROOT/supabase/tests/empreinte.sql" > "$PROD"
if diff -u --label production --label depot "$PROD" "$LOCALE" > "$ROOT/supabase/.ecart.diff"; then
  echo "Aucun écart : la production a exactement le schéma du dépôt ($(wc -l < "$LOCALE") objets)."
  rm -f "$PROD" "$ROOT/supabase/.ecart.diff"
else
  echo "Écart entre la production (-) et le dépôt (+) :"
  grep -E '^[-+][a-z]' "$ROOT/supabase/.ecart.diff" | cut -c1-220
  rm -f "$PROD"
  exit 1
fi
