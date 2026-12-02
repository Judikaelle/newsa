#!/usr/bin/env bash
# Vérifie que chaque page et chaque API de Newsa répond sans erreur.
# Démarre une copie sur un port à part, en mode démo, avec une base temporaire
# remplie de données factices : ni ta base ni ton app ne sont touchées.
# Usage : npm run build && npm run test:pages
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${NEWSA_TEST_PORT:-3099}"
DATA="$(mktemp -d)"
LOG="$DATA/serveur.log"
cleanup() { [ -n "${PID:-}" ] && kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null; rm -rf "$DATA"; }
trap cleanup EXIT

[ -d .next ] || { echo "Pas de build : lance d'abord npm run build" >&2; exit 2; }

NEWSA_DATA_DIR="$DATA" NEWSA_MOCK=1 NEWSA_NOTIFY=0 NEWSA_SYNTH_PROVIDER=none NODE_NO_WARNINGS=1 \
  npx next start -H 127.0.0.1 -p "$PORT" >"$LOG" 2>&1 &
PID=$!
for _ in $(seq 1 60); do curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/matin" && break; sleep 0.5; done

# Données factices (la base vient d'être créée et migrée par le serveur).
IDS=$(node tests/fixtures/semer-pages.mjs "$DATA/newsa.db") || { echo "Impossible de préparer les données" >&2; cat "$LOG"; exit 1; }
read -r RUN DISC KEY <<<"$IDS"

ROUTES=(
  "/" "/actu" "/actu?zone=monde&theme=sante" "/actu?q=test"
  "/tendances" "/tendances?zone=monde&theme=sante" "/tendances/sujet/$KEY"
  "/veille" "/historique" "/historique?q=godot&type=all" "/reglages"
  "/runs/$RUN" "/runs/$DISC"
  "/api/runs/$RUN" "/api/runs/$RUN/export" "/api/tableau?zone=france" "/api/matin"
)
fail=0
for r in "${ROUTES[@]}"; do
  body="$(curl -s -m 60 -w '\n%{http_code}' "http://127.0.0.1:$PORT$r")"
  code="${body##*$'\n'}"
  if [ "$code" = "200" ] && ! grep -qE "Application error|Internal Server Error|Unhandled Runtime Error" <<<"$body"; then
    printf "  ok   %s\n" "$r"
  else
    printf "  ÉCHEC %s (HTTP %s)\n" "$r" "$code"; fail=1
  fi
done
if [ "$fail" = 1 ]; then echo "--- journal du serveur"; tail -40 "$LOG"; exit 1; fi
echo "Toutes les pages répondent."
