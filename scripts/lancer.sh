#!/usr/bin/env bash
# Lanceur de bureau : démarre le serveur Newsa s'il ne tourne pas déjà,
# attend qu'il réponde, puis ouvre l'app dans sa fenêtre de bureau (desktop/, Electron).
# Avec systemd, le serveur tourne dans une unité utilisateur transitoire « newsa-app » :
# il survit à la fermeture de la fenêtre (la veille continue) et s'arrête à la
# déconnexion. Journal : journalctl --user -u newsa-app -f
# Sans systemd (macOS…), il tourne en arrière-plan ; journal : data/serveur.log
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
DIR="$(pwd)"
# 127.0.0.1 : le serveur n'écoute que sur cette machine (pas sur le réseau local).
URL="http://127.0.0.1:3030"

# Un lanceur graphique n'a pas le PATH du terminal : on ajoute les dossiers habituels de Node et de Claude Code.
for d in /home/linuxbrew/.linuxbrew/bin /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do
  [ -d "$d" ] && PATH="$d:$PATH"
done
export PATH
open_url() { if command -v xdg-open >/dev/null; then xdg-open "$1"; else open "$1"; fi; }

notify() { command -v notify-send >/dev/null && notify-send -a Newsa -i "$DIR/icon.svg" "Newsa" "$1"; }
up() { curl -fs -o /dev/null --max-time 2 "$URL/"; }

if ! up; then
  if [ ! -d "$DIR/.next" ]; then
    notify "Newsa n'est pas encore construit. Lance « npm run setup » dans $DIR."
    exit 1
  fi
  if command -v systemd-run >/dev/null; then
    # Reste d'un lancement précédent qui a échoué : on repart proprement.
    systemctl --user reset-failed newsa-app.service 2>/dev/null
    systemctl --user stop newsa-app.service 2>/dev/null
    systemd-run --user --quiet --unit=newsa-app --description="Newsa (veille last30days)" \
      --working-directory="$DIR" --setenv=PATH="$PATH" \
      npm start
  else
    mkdir -p "$DIR/data"
    nohup npm start >"$DIR/data/serveur.log" 2>&1 &
  fi
  for _ in $(seq 1 60); do
    up && break
    sleep 0.5
  done
  if ! up; then
    notify "Le serveur ne démarre pas. Journal : journalctl --user -u newsa-app (ou data/serveur.log)"
    exit 1
  fi
fi

ELECTRON="$DIR/desktop/node_modules/electron/dist/electron"
[ "$(uname)" = Darwin ] && ELECTRON="$DIR/desktop/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
if [ ! -x "$ELECTRON" ]; then
  # Fenêtre de bureau pas installée : on se rabat sur le navigateur.
  notify "Fenêtre de bureau absente (cd desktop && npm install). Ouverture dans le navigateur."
  open_url "$URL"
  exit 0
fi
# --ozone-platform-hint=auto : fenêtre Wayland native sous KDE (X11 sinon).
exec "$ELECTRON" --ozone-platform-hint=auto "$DIR/desktop" "$@"
