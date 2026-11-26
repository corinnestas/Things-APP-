#!/bin/bash
# Double-clique sur ce fichier (dans le Finder) pour lancer Ordo et l'ouvrir dans ton navigateur.
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  for p in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin"; do
    [ -x "$p/node" ] && export PATH="$p:$PATH"
  done
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé. Télécharge la version LTS sur https://nodejs.org puis relance ce fichier."
  open "https://nodejs.org/fr/download"
  read -r -p "Appuie sur Entrée pour fermer…"
  exit 1
fi

PORT="${PORT:-4747}"
if curl -s "http://localhost:$PORT/api/counts" >/dev/null 2>&1; then
  echo "Ordo tourne déjà."
  open "http://localhost:$PORT"
  exit 0
fi

(sleep 1 && open "http://localhost:$PORT") &
echo "Ordo démarre… (ferme cette fenêtre pour l'arrêter)"
exec node --disable-warning=ExperimentalWarning src/server.js
