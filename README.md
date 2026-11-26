# Ordo

Gestionnaire de tâches personnel qui reprend les fonctionnalités de Things 3, avec en plus :

- **Résumés et priorisation** : un point clair sur ce qui est en retard, prévu, à venir, et un classement « par quoi commencer » avec les raisons.
- **Suivi du temps par projet** : minuteur sur une tâche ou un projet, ajout manuel, statistiques par projet, par jour et par tâche.
- **Connecteur MCP** : Claude (Desktop ou Code) peut lire et piloter tes tâches, faire des résumés, prioriser, lancer des minuteurs.
- **Import depuis Things 3** : toutes tes tâches, projets, zones, sections, tags, checklists, échéances, rappels et répétitions. Ré-importable sans doublon.

Tout tourne en local sur ton Mac. Tes données sont dans un seul fichier : `~/.ordo/ordo.sqlite`.

## Fonctionnalités

| Things 3 | Ordo |
|---|---|
| À classer, Aujourd'hui (+ Ce soir), À venir, À tout moment, Un jour, Archive, Corbeille | ✅ mêmes vues |
| Projets avec progression, sections (headings), notes, échéance, date de début | ✅ |
| Zones (areas) regroupant projets et tâches | ✅ |
| Tags, filtrage par tag | ✅ |
| Checklists dans les tâches | ✅ |
| Dates « Quand », échéances, rappels à heure fixe | ✅ (notifications quand Ordo est ouvert) |
| Tâches répétitives | ✅ jour / semaine / mois / année, tous les N |
| Recherche rapide (⌘K) | ✅ insensible aux accents, crée une tâche si rien n'est trouvé |
| Saisie rapide | ✅ `Appeler Marie #travail !! @demain` |
| Glisser-déposer | ✅ réordonner, déplacer vers un projet / une zone / Aujourd'hui… |
| Priorités | ➕ aucune / basse / moyenne / haute |
| Résumé & priorités | ➕ |
| Temps passé par projet | ➕ |
| Connecteur MCP pour Claude | ➕ |

## Installation sur Mac

1. Installe **Node.js 22.13 ou plus récent** (la version LTS proposée convient) depuis <https://nodejs.org/fr/download>, ou avec Homebrew : `brew install node`.
2. Récupère le dossier `ordo` (clone GitHub ou copie) où tu veux, par exemple `~/Ordo`.
3. Double-clique sur **`Lancer Ordo.command`**. Ordo s'ouvre dans ton navigateur sur <http://localhost:4747>.
   (La première fois, macOS peut demander confirmation : clic droit → Ouvrir.)

En ligne de commande, c'est pareil : `npm start`. Aucune dépendance à installer (`npm install` n'est pas nécessaire).

## Importer tes données Things

Dans Ordo : **Réglages & import → Importer**. La base de Things est trouvée automatiquement.

Ou en ligne de commande : `npm run import-things`.

Si macOS refuse l'accès (« Operation not permitted »), ouvre **Réglages Système → Confidentialité et sécurité → Accès complet au disque**, autorise **Terminal**, puis relance Ordo. Things n'est jamais modifié : Ordo lit une copie de sa base.

Tu peux ré-importer autant de fois que tu veux pendant la transition : les éléments déjà importés sont mis à jour, pas dupliqués.

## Connecteur MCP (Claude)

Une seule commande ajoute Ordo à **Claude Desktop** et à **Claude Code** (si installé) :

```bash
npm run setup-mcp
```

Puis redémarre Claude Desktop. À la main, ça donne :

- Claude Desktop (`~/Library/Application Support/Claude/claude_desktop_config.json`) :

  ```json
  {
    "mcpServers": {
      "ordo": {
        "command": "/chemin/vers/node",
        "args": ["--disable-warning=ExperimentalWarning", "/chemin/vers/ordo/src/mcp.js"]
      }
    }
  }
  ```

- Claude Code : `claude mcp add ordo -s user -- node --disable-warning=ExperimentalWarning /chemin/vers/ordo/src/mcp.js`

La page **Réglages** d'Ordo affiche ces commandes avec les bons chemins.

Le connecteur lit et écrit la même base que l'app : pas besoin que l'app soit ouverte.

### Outils disponibles

`list_tasks`, `get_task`, `create_task`, `create_tasks`, `update_task`, `complete_task`, `cancel_task`, `reopen_task`, `trash_task`, `checklist`, `list_projects`, `get_project`, `create_project`, `update_project`, `list_areas`, `create_area`, `list_tags`, `search`, `get_summary`, `prioritize`, `start_timer`, `stop_timer`, `get_timer`, `log_time`, `time_report`, `import_things`.

Exemples à demander à Claude :

- « Fais-moi le point sur ma journée. »
- « Par quoi je devrais commencer ? Mets les 3 premières dans Aujourd'hui. »
- « Combien de temps j'ai passé sur chaque projet ce mois-ci ? »
- « Crée un projet Déménagement avec les sections Cartons et Administratif, et 5 tâches pour démarrer. »
- « Lance le minuteur sur Refonte du site. »

## Comment la priorisation fonctionne

Chaque tâche disponible reçoit un score : retard sur l'échéance (le plus fort), échéance proche, priorité choisie, prévue aujourd'hui ou repoussée depuis plusieurs jours, tags comme `urgent` / `important` / `prioritaire`, ancienneté, tâche déjà commencée. Ordo affiche le classement avec les raisons. Avec le connecteur MCP, Claude peut s'en servir pour proposer un plan et l'appliquer.

## Développement

```bash
npm test        # tests (logique, import Things)
npm start       # serveur web sur le port 4747 (PORT=xxxx pour changer)
npm run mcp     # serveur MCP en stdio
```

Variables utiles : `ORDO_DB` (chemin de la base), `ORDO_DATA_DIR`, `PORT`.

Structure :

- `src/db.js` : schéma SQLite (module `node:sqlite` intégré à Node).
- `src/store.js` : logique métier (vues, projets, tâches, minuteurs…).
- `src/insights.js` : résumés et priorisation.
- `src/server.js` : API JSON + interface web.
- `src/mcp.js` : serveur MCP.
- `src/import-things.js` : import depuis Things 3.
- `public/` : interface (HTML, CSS, JavaScript sans framework).
