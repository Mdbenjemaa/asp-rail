#!/usr/bin/env bash
# Ne jamais afficher de valeur de clé ou écrire de rapport non expurgé.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
config="$root/.gitleaks.toml"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Les deux formats se ressemblent ; tester avec des valeurs aléatoires
# qui n'ont aucun compte ni service associé.
mkdir -p "$tmp/public" "$tmp/prive"
python3 - "$tmp" <<'PYTHON'
import pathlib
import secrets
import sys
root = pathlib.Path(sys.argv[1])
(root / "public" / "sample.txt").write_text(
    'SB_KEY = "' + "sb_" + "publishable_" + secrets.token_urlsafe(24) + '"\n'
)
(root / "prive" / "sample.txt").write_text(
    'SB_KEY = "' + "sb_" + "secret_" + secrets.token_urlsafe(24) + '"\n'
)
PYTHON

gitleaks dir --config "$config" --redact=100 --no-banner "$tmp/public"
status=0
gitleaks dir --config "$config" --redact=100 --no-banner \
  --report-format json --report-path "$tmp/test-redacted.json" "$tmp/prive" || status=$?
if [ "$status" -ne 1 ]; then
  echo "Échec du test : la clé privée fictive doit provoquer exactement une sortie 1." >&2
  exit 1
fi

# Confirmer que le code 1 vient d'une vraie détection, pas d'une erreur.
python3 - "$tmp/test-redacted.json" <<'PYTHON'
import json
import sys
with open(sys.argv[1]) as f:
    findings = json.load(f)
assert any(x["RuleID"] == "supabase-secret-key" for x in findings), "Règle Supabase non déclenchée"
PYTHON

# Vérifier la protection des fichiers à la racine ET dans les sous-dossiers.
for fichier in .env .env.production app/.env app/.env.production supabase/.env.local app/cle.pem; do
  git check-ignore -q --no-index "$fichier" || { echo "Fichier non ignoré : $fichier" >&2; exit 1; }
done
for fichier in .env.example app/.env.example; do
  if git check-ignore -q --no-index "$fichier"; then
    echo "Modèle de configuration ignoré par erreur : $fichier" >&2
    exit 1
  fi
done

# Le premier scan couvre les secrets supprimés depuis un ancien commit ;
# le second vérifie aussi l'arbre final, notamment les résolutions de conflits.
gitleaks git --config "$config" --redact=100 --no-banner --log-opts="HEAD --full-history" .
gitleaks dir --config "$config" --redact=100 --no-banner .
