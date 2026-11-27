# Ordo

Gestionnaire de tâches personnel qui reprend les repères de Things 3 (À classer, Aujourd'hui, Ce soir, À venir, À tout moment, Un jour, Archive) et ajoute :

- **Projets → missions → tâches** : tes grands projets (par exemple une entreprise, un bien, l'administratif) contiennent des missions, qui contiennent des tâches.
- **IA locale** (Qwen via Ollama, rien ne quitte le Mac) : briefing du matin qui range ta journée tout seul, bilan du soir avec la prévision de demain, assistant qui agit dans l'app (« décale le notaire à lundi »), agent qui optimise une liste de tâches.
- **Marquage IA** : tout ce que l'IA a écrit ou modifié apparaît avec un dégradé violet-rose et le badge ✦. Un clic sur « C'est la mienne ✓ » retire le marquage, et chaque action de l'IA peut être annulée.
- **Dictée** : tu parles (« dans Agence je dois faire une publication LinkedIn et voir avec Alex les cartes de visite »), Whisper transcrit en local, l'IA découpe en tâches et les range dans le bon projet.
- **Conseil et citation du jour** : une phrase sur la productivité le matin, une sur le repos et le fait de se ménager le soir.
- **Notifications Mac** : priorités du jour, rappels, pauses après un long moment de travail, fin de session focus, bilan du soir.
- **Rapport du jour, matrice des priorités, sessions focus, temps passé** par projet et par mission.
- **Connecteur MCP** pour Claude Desktop et Claude Code, et **import Things 3**.

Tes données sont dans un seul fichier : `~/.ordo/ordo.sqlite`.

## Installation sur Mac

1. Installe **Node.js 22.13 ou plus récent** depuis <https://nodejs.org/fr/download> (ou un Node privé dans `~/.ordo/runtime/node`, que le lanceur trouve tout seul).
2. Récupère le dossier `ordo` où tu veux, par exemple `~/Ordo`.
3. Double-clique sur **`Lancer Ordo.command`**. Ordo s'ouvre sur <http://localhost:4747>. (La première fois : clic droit → Ouvrir.)

Aucune dépendance à installer : pas de `npm install`.

### Démarrage automatique

Dans **Réglages → Démarrage automatique**, active l'interrupteur. Ou dans le Terminal :

```bash
node scripts/autostart.js on       # Ordo + Ollama démarrent avec ta session
node scripts/autostart.js status   # état
node scripts/autostart.js off      # retirer
```

Ça crée deux LaunchAgents dans `~/Library/LaunchAgents` (aucun mot de passe administrateur). Ollama y est lancé avec `OLLAMA_FLASH_ATTENTION=1` et `OLLAMA_KV_CACHE_TYPE=q8_0`, qui accélèrent un gros modèle et réduisent la mémoire du contexte. Journaux : `~/.ordo/server.log` et `~/.ordo/ollama.log`.

## IA locale

Ordo parle à [Ollama](https://ollama.com) sur `http://127.0.0.1:11434`. Modèle par défaut : `qwen3.6:27b-q4_K_M` (modifiable dans les réglages).

Ce qui la rend efficace avec un modèle local :

- **Sorties structurées** : chaque demande impose un schéma JSON (grammaire contrainte par Ollama), avec des références courtes (T1, T2…) et des listes fermées pour les projets et les actions. Pas de texte à re-analyser, pas d'invention de tâches.
- **Contexte compact** : seules les tâches utiles sont envoyées, en une ligne chacune, avec un budget de tokens. Les faits (échéances, retards) sont calculés par Ordo, pas par le modèle.
- **Réponses courtes** : le briefing ne contient que l'essentiel (titre, 3 priorités, plan matin / après-midi / soir, à reporter, un conseil). Ordo met le tout en forme.
- **En arrière-plan** : le briefing est préparé à partir de 8 h (ou à l'ouverture d'Ordo), le bilan du soir à l'heure du rapport. Tu n'attends pas.
- **Réflexion désactivée** (`think: false`), température basse, une seule demande à la fois, prompts système stables pour réutiliser le cache.
- **Repli sans IA** : si Ollama ne répond pas, Ordo produit quand même un briefing calculé.

Sur un Mac avec 24 Go, un modèle de 27B est lent (quelques tokens par seconde). Pour lui laisser plus de mémoire GPU, tu peux lancer toi-même `sudo sysctl iogpu.wired_limit_mb=20480` (à refaire après chaque redémarrage).

### Dictée

Le micro (barre du bas, ou touche **D**) enregistre en 16 kHz et envoie l'audio à `whisper-cli` ([whisper.cpp](https://github.com/ggml-org/whisper.cpp)) en local. Ordo cherche le binaire dans `~/.ordo/runtime/whisper/` puis dans le PATH, et le modèle dans `~/.ordo/models/`. Sans Whisper, la dictée du navigateur prend le relais.

## Importer tes données Things

**Réglages & import → Importer**, ou `npm run import-things`. Les zones Things deviennent des projets Ordo, les projets Things des missions. Ré-importable sans doublon.

Si macOS refuse l'accès (« Operation not permitted ») : **Réglages Système → Confidentialité et sécurité → Accès complet au disque**, autorise **Terminal** (ou l'app qui lance Ordo), puis relance Ordo. Things n'est jamais modifié.

## Connecteur MCP (Claude)

```bash
node scripts/setup-mcp.js
```

Ajoute Ordo à **Claude Desktop** et à **Claude Code** (si installé), puis redémarre Claude Desktop. La page **Réglages** affiche aussi la configuration avec les bons chemins. Ce que Claude crée ou modifie porte le marquage IA.

Outils : `list_tasks`, `get_task`, `create_task`, `create_tasks`, `update_task`, `complete_task`, `cancel_task`, `reopen_task`, `trash_task`, `checklist`, `list_projects`, `get_project`, `create_project`, `update_project`, `list_areas`, `create_area`, `list_tags`, `search`, `get_summary`, `prioritize`, `start_timer`, `stop_timer`, `get_timer`, `log_time`, `time_report`, `import_things`, `daily_report`, `eisenhower_matrix`, `start_focus`, `ai_briefing`, `ai_command`, `ai_actions`, `ai_undo`, `quote_of_day`, `get_settings`, `update_settings`.

Dans l'API, « area » correspond à un projet Ordo et « project » à une mission.

## Raccourcis

- **⌘1 … ⌘6** (ou ⌥1…⌥6) : À classer, Aujourd'hui, À venir, À tout moment, Un jour, Archive
- **N** ou **Espace** : nouvelle tâche · **⌘F** ou **/** : recherche · **D** : dicter · **I** : demander à l'IA
- Tâche sélectionnée : **T** Aujourd'hui · **E** Ce soir · **R** À tout moment · **O** Un jour · **F** focus · **⌘↩** terminer
- Saisie rapide : `Appeler Marie #travail !! @demain`

## Développement

```bash
npm test        # tests (logique, import Things, IA avec un faux Ollama)
npm start       # serveur web sur le port 4747 (PORT=xxxx pour changer)
npm run mcp     # serveur MCP en stdio
```

Variables : `ORDO_DB`, `ORDO_DATA_DIR`, `PORT`, `ORDO_NO_NATIVE_NOTIFY=1` (pas de notification macOS).

- `src/db.js` : schéma SQLite (`node:sqlite`).
- `src/store.js` : logique métier.
- `src/insights.js` : résumés, priorisation, matrice, rapport du jour.
- `src/ai.js` : IA locale (Ollama, Whisper), briefings, assistant, dictée, annulation.
- `src/notifier.js`, `src/sensor.js` : notifications et capteur d'activité (facultatif).
- `src/quotes.js` : citations du matin et du soir.
- `src/server.js` : API JSON + interface web. `src/mcp.js` : serveur MCP.
- `src/import-things.js` : import Things 3.
- `scripts/` : démarrage automatique, installation du connecteur MCP.
- `public/` : interface (HTML, CSS, JavaScript sans framework).
