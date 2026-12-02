#!/usr/bin/env bash
# Démarre Newsa automatiquement à l'ouverture de session (service systemd utilisateur),
# pour que la veille tourne même sans terminal ouvert.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(pwd)"
NPM="$(command -v npm)"
UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/newsa.service" <<UNIT
[Unit]
Description=Newsa (veille last30days)
After=network-online.target

[Service]
WorkingDirectory=$DIR
ExecStart=$NPM start
Environment=PATH=$PATH
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now newsa.service
echo "Newsa tourne en arrière-plan : http://localhost:3030"
echo "Journal : journalctl --user -u newsa -f   ·   Arrêt : systemctl --user disable --now newsa"
