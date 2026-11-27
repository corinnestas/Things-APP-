#!/bin/bash
# Double-clique sur ce fichier (dans le Finder) pour lancer Ordo et l'ouvrir dans ton navigateur.
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  for p in "$HOME/.ordo/runtime/node/bin" /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin"; do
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

# L'IA locale : si Ollama est installé mais éteint, on le démarre en arrière-plan.
if ! curl -s -m 2 "http://127.0.0.1:11434/api/tags" >/dev/null 2>&1; then
  for o in "$HOME/Applications/Ollama.app/Contents/Resources/ollama" /Applications/Ollama.app/Contents/Resources/ollama; do
    if [ -x "$o" ]; then
      mkdir -p "$HOME/.ordo"
      OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 nohup "$o" serve >> "$HOME/.ordo/ollama.log" 2>&1 &
      echo "IA locale (Ollama) démarrée."
      break
    fi
  done
fi
if curl -s "http://localhost:$PORT/api/counts" >/dev/null 2>&1; then
  echo "Ordo tourne déjà."
  open "http://localhost:$PORT"
  exit 0
fi

(sleep 1 && open "http://localhost:$PORT") &
echo "Ordo démarre… (ferme cette fenêtre pour l'arrêter)"
echo "Astuce : « npm run autostart » le lance tout seul à chaque démarrage du Mac."
exec node --disable-warning=ExperimentalWarning src/server.js
