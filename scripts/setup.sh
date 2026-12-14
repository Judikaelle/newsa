#!/usr/bin/env bash
# Installe Newsa : moteur last30days (version épinglée), dépendances Node, build.
set -euo pipefail
cd "$(dirname "$0")/.."

ENGINE_REPO="https://github.com/mvanhorn/last30days-skill.git"
ENGINE_TAG="${NEWSA_ENGINE_TAG:-v4.10.0}"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

say "1/4 Python 3.12+"
PY=""
for cand in "${NEWSA_PYTHON:-}" python3.14 python3.13 python3.12 python3; do
  [ -n "$cand" ] || continue
  if command -v "$cand" >/dev/null 2>&1 && "$cand" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' 2>/dev/null; then
    PY="$(command -v "$cand")"; break
  fi
done
if [ -z "$PY" ]; then
  echo "Aucun Python 3.12+ trouvé. Installe-le (Debian/Ubuntu : apt install python3.12, Fedora : dnf install python3.13, macOS ou Linux immuable : brew install python@3.13), puis relance." >&2
  exit 1
fi
echo "OK : $PY ($("$PY" --version))"

say "2/4 Moteur last30days ($ENGINE_TAG)"
if [ -d engine/.git ] && [ -z "${NEWSA_ENGINE_TAG:-}" ]; then
  # Moteur déjà installé (peut-être mis à jour depuis Réglages) : on le garde tel quel.
  echo "Moteur déjà installé : $(git -C engine describe --tags 2>/dev/null || echo 'version inconnue'), conservé."
elif [ -d engine/.git ]; then
  git -C engine fetch --depth 1 origin "refs/tags/$ENGINE_TAG:refs/tags/$ENGINE_TAG"
  git -C engine -c advice.detachedHead=false checkout -q "$ENGINE_TAG"
elif [ -e engine ]; then
  echo "engine/ existe déjà (lien ou copie manuelle) : laissé tel quel."
else
  git clone --quiet --depth 1 --branch "$ENGINE_TAG" "$ENGINE_REPO" engine
fi
"$PY" engine/skills/last30days/scripts/last30days.py --mock --emit=json --auto-resolve --no-browser-cookies -- "test" >/dev/null 2>&1 \
  && echo "OK : le moteur répond (mode démo)" \
  || { echo "Le moteur ne démarre pas. Lance : $PY engine/skills/last30days/scripts/last30days.py --diagnose" >&2; exit 1; }

say "3/4 Configuration"
if [ ! -f .env.local ]; then
  sed "s#^NEWSA_PYTHON=.*#NEWSA_PYTHON=$PY#" .env.example > .env.local
  echo ".env.local créé."
else
  echo ".env.local existe déjà : non modifié."
fi
if command -v "${NEWSA_CLAUDE_BIN:-claude}" >/dev/null 2>&1; then
  echo "Claude Code trouvé : les briefs seront rédigés avec ton abonnement."
else
  echo "Claude Code introuvable : les briefs seront bruts tant qu'il n'est pas installé (npm i -g @anthropic-ai/claude-code, puis « claude » pour te connecter)."
fi

say "4/4 Dépendances et build"
npm ci --no-fund --no-audit
npm run build

say "Fenêtre de bureau (facultatif)"
if (cd desktop && npm ci --no-fund --no-audit); then echo "OK : lance Newsa avec scripts/lancer.sh"; else echo "Échec : Newsa s'ouvrira dans le navigateur."; fi

say "Entrée dans le menu des applications"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
if [ "$(uname)" != Linux ]; then
  echo "Sur macOS : lance Newsa avec scripts/lancer.sh (ou npm start)."
elif [ -f "$APPS/newsa.desktop" ]; then
  echo "Déjà présente : $APPS/newsa.desktop, laissée telle quelle."
else
  mkdir -p "$APPS"
  cat > "$APPS/newsa.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Newsa
GenericName=Veille des 30 derniers jours
Comment=Ce qui se dit sur un sujet, classé par ce qui a fait réagir
Exec=$PWD/scripts/lancer.sh
Path=$PWD
Icon=$PWD/icon.svg
Terminal=false
Categories=Network;News;
StartupNotify=true
StartupWMClass=newsa
DESKTOP
  command -v update-desktop-database >/dev/null && update-desktop-database "$APPS" 2>/dev/null
  echo "Newsa apparaît dans le menu des applications."
fi

say "Terminé. Ouvre Newsa depuis le menu des applications (ou npm start  →  http://localhost:3030)."
