#!/bin/bash
# Recrée la base d'ASP Rail depuis supabase/migrations dans un Supabase local (Docker), puis lance les tests de
# cloisonnement entre entreprises (supabase/tests/*.test.sql). Rien ne touche la production.
#
#   bash scripts/tester_base.sh            # démarre un Supabase local, teste, puis l'arrête
#   DB_URL=postgresql://… bash scripts/tester_base.sh   # utilise une base locale déjà prête (et vide)
#
# Prérequis : Docker, Node 20+ (pour npx supabase), psql.
# Écrit l'empreinte du schéma obtenu dans supabase/.empreinte-locale.txt (voir scripts/ecart_schema.sh).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SB_DIR=""
arreter() { if [ -n "$SB_DIR" ]; then (cd "$SB_DIR" && npx -y supabase@3 stop --no-backup >/dev/null 2>&1 || true); rm -rf "$SB_DIR"; fi; }
trap arreter EXIT

if [ -z "${DB_URL:-}" ]; then
  # Projet Supabase vide dans un dossier à part : la CLI n'applique pas elle-même nos migrations (certaines
  # partagent le même numéro de version) ; on les passe dans l'ordre avec psql, comme en production.
  SB_DIR="$(mktemp -d)"
  (cd "$SB_DIR" && npx -y supabase@3 init --force >/dev/null \
    && npx -y supabase@3 start -x studio,imgproxy,mailpit,inbucket,edge-runtime,logflare,vector,supavisor,postgres-meta,realtime >/dev/null)
  DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
fi

export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
echo "Migrations :"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "  $(basename "$f")"
  psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>"$ROOT/supabase/.migration.log" \
    || { cat "$ROOT/supabase/.migration.log"; exit 1; }
done
rm -f "$ROOT/supabase/.migration.log"

psql "$DB_URL" -qAt -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/empreinte.sql" > "$ROOT/supabase/.empreinte-locale.txt"
echo "Schéma recréé : $(wc -l < "$ROOT/supabase/.empreinte-locale.txt") objets."

echo "Tests :"
for t in "$ROOT"/supabase/tests/*.test.sql; do
  sortie="$(psql "$DB_URL" -qAt -v ON_ERROR_STOP=1 -f "$t" 2>&1)" && ok=1 || ok=0
  echo "$sortie" | grep -E '^(ok|not ok|#)' | sed 's/^/  /'
  echo "$sortie" | grep -E 'NOTICE:  Fuite' | sed 's/^.*NOTICE:  /  /' || true
  if [ "$ok" -ne 1 ] || echo "$sortie" | grep -Eq '^[[:space:]]*not ok([[:space:]]|$)'; then echo "$sortie" | grep -E 'ERROR' | sed 's/^/  /'; echo "Échec : $(basename "$t")"; exit 1; fi
done
echo "Base : tout est vert."
