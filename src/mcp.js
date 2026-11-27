// Serveur MCP d'Ordo (transport stdio, JSON-RPC 2.0, sans dépendance).
// Permet à Claude (Desktop, Code…) de lire et piloter tes tâches.
// Usage dans la config MCP : { "command": "node", "args": ["--disable-warning=ExperimentalWarning", "/chemin/vers/ordo/src/mcp.js"] }
import readline from 'node:readline';
import { openDb } from './db.js';
import { createStore, humanDuration } from './store.js';
import { summarize, prioritize, eisenhower, dailyReport } from './insights.js';
import { importThings, findThingsDatabase } from './import-things.js';
import * as ai from './ai.js';
import { quoteOfDay } from './quotes.js';

const store = createStore(openDb());
const VERSION = '2.0.0';
// Ce que Claude crée ou modifie par ce connecteur est marqué « IA » dans l'app (dégradé de couleur).
const BY_CLAUDE = { ai_origin: 'claude', ai_reason: 'Créée par Claude (connecteur MCP)' };

const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });
const bool = (description) => ({ type: 'boolean', description });
const strList = (description) => ({ type: 'array', items: { type: 'string' }, description });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const WHEN = str("Quand : 'inbox', 'today' (aujourd'hui), 'evening' (ce soir), 'tomorrow', 'anytime', 'someday', un jour de la semaine ('lundi'), '+3' (dans 3 jours) ou une date YYYY-MM-DD. Vide = À tout moment.");
const DATE = str("Date : YYYY-MM-DD, 'today', 'demain', 'vendredi', '+7'… ('' pour effacer)");
const TASK_REF = str("Id de la tâche, ou son titre (exact ou partiel s'il est unique)");
const PROJECT_REF = str('Id ou nom de la mission (dans Ordo, une « mission » regroupe des tâches)');
const AREA_REF = str("Id ou nom du projet (dans Ordo, un « projet » est un grand domaine ou client, ex. un client ou un bien, qui contient des missions)");

const taskOut = (t) => ({
  id: t.id,
  title: t.title,
  notes: t.notes || undefined,
  status: t.status,
  when: t.start === 'inbox' ? 'inbox' : t.start === 'someday' ? 'someday' : t.start_date ? (t.evening ? `${t.start_date} (soir)` : t.start_date) : 'anytime',
  deadline: t.deadline || undefined,
  reminder: t.reminder || undefined,
  priority: t.priority || undefined,
  project: t.project_title || undefined,
  heading: t.heading_title || undefined,
  area: t.area_title || undefined,
  tags: t.tags?.length ? t.tags : undefined,
  checklist: t.checklist?.length ? t.checklist.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.title} (${c.id})`) : undefined,
  repeat: t.repeat ? `tous les ${t.repeat.every} ${t.repeat.unit}` : undefined,
  overdue: t.overdue || undefined,
  ai: t.ai_origin ? `créée par l'IA (${t.ai_origin})` : t.ai_touched_at ? "modifiée par l'IA" : undefined,
  time_spent: t.time_spent_seconds ? humanDuration(t.time_spent_seconds) : undefined,
  completed_at: t.completed_at || undefined,
});

const projectOut = (p) => ({
  id: p.id,
  title: p.title,
  notes: p.notes || undefined,
  area: p.area_title || undefined,
  status: p.status,
  when: p.start === 'someday' ? 'someday' : p.start_date || 'anytime',
  deadline: p.deadline || undefined,
  open_tasks: p.open_tasks,
  completed_tasks: p.completed_tasks,
  progress: `${Math.round(p.progress * 100)} %`,
  time_spent: humanDuration(p.time_spent_seconds),
  tags: p.tags?.length ? p.tags : undefined,
  headings: p.headings?.map((h) => h.title),
});

const TOOLS = [
  {
    name: 'list_tasks',
    description: "Liste des tâches d'une vue : inbox (À classer), today (Aujourd'hui), upcoming (À venir), anytime (À tout moment), someday (Un jour), logbook (Archive, terminées), trash (Corbeille), ou filtrées par projet / zone / tag.",
    inputSchema: obj({
      view: { type: 'string', enum: ['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'trash', 'all'], description: 'Vue (défaut : today, ou celle du filtre)' },
      project: PROJECT_REF,
      area: AREA_REF,
      tag: str('Nom du tag'),
      include_completed: bool('Inclure les tâches terminées (vue projet / all)'),
      limit: num('Nombre maximum de résultats'),
    }),
    run: (a) => {
      const view = a.view || (a.project ? 'project' : a.area ? 'area' : a.tag ? 'tag' : 'today');
      const list = store.listTasks({ ...a, view });
      return { view, count: list.length, tasks: list.map(taskOut) };
    },
  },
  {
    name: 'get_task',
    description: "Détail complet d'une tâche (notes, checklist, tags, temps passé…).",
    inputSchema: obj({ task: TASK_REF }, ['task']),
    run: (a) => taskOut(store.resolveTask(a.task)),
  },
  {
    name: 'create_task',
    description: "Crée une tâche. Sans projet/zone ni 'when', elle va dans « À classer » (inbox).",
    inputSchema: obj(
      {
        title: str('Titre'),
        notes: str('Notes'),
        when: WHEN,
        deadline: DATE,
        reminder: str('Heure de rappel HH:MM (le jour prévu)'),
        priority: { type: 'integer', minimum: 0, maximum: 3, description: '0 aucune, 1 basse, 2 moyenne, 3 haute' },
        project: PROJECT_REF,
        heading: str('Section du projet (nom)'),
        area: AREA_REF,
        tags: strList('Tags (créés si besoin)'),
        checklist: strList('Éléments de checklist'),
        repeat: str("Répétition : 'daily', 'weekly', 'monthly', 'yearly' ou JSON {\"every\":2,\"unit\":\"week\"}"),
      },
      ['title'],
    ),
    run: (a) => taskOut(store.createTask({ ...a, ...BY_CLAUDE })),
  },
  {
    name: 'create_tasks',
    description: 'Crée plusieurs tâches en une fois (mêmes champs que create_task pour chacune).',
    inputSchema: obj({ tasks: { type: 'array', items: { type: 'object' }, description: 'Liste de tâches { title, when, project, … }' } }, ['tasks']),
    run: (a) => ({ created: a.tasks.map((t) => taskOut(store.createTask({ ...t, ...BY_CLAUDE }))) }),
  },
  {
    name: 'update_task',
    description: "Modifie une tâche : titre, notes, quand, échéance, rappel, priorité, projet, section, zone, tags, répétition. Passe '' pour effacer un champ.",
    inputSchema: obj(
      {
        task: TASK_REF,
        title: str('Nouveau titre'),
        notes: str('Nouvelles notes'),
        when: WHEN,
        deadline: DATE,
        reminder: str('HH:MM'),
        priority: { type: 'integer', minimum: 0, maximum: 3 },
        project: PROJECT_REF,
        heading: str('Section'),
        area: AREA_REF,
        tags: strList('Remplace tous les tags'),
        add_tags: strList('Ajoute ces tags'),
        repeat: str("Répétition ('' pour arrêter)"),
      },
      ['task'],
    ),
    run: ({ task, ...patch }) => taskOut(store.updateTask(store.resolveTask(task).id, { ...patch, by_ai: true, ai_reason: 'Modifiée par Claude (connecteur MCP)' })),
  },
  {
    name: 'complete_task',
    description: "Marque une ou plusieurs tâches comme terminées (une tâche répétitive crée automatiquement l'occurrence suivante).",
    inputSchema: obj({ tasks: strList('Ids ou titres des tâches') }, ['tasks']),
    run: (a) => ({ completed: a.tasks.map((t) => taskOut(store.completeTask(store.resolveTask(t).id))) }),
  },
  {
    name: 'cancel_task',
    description: "Annule une tâche (elle part dans l'Archive comme annulée).",
    inputSchema: obj({ task: TASK_REF }, ['task']),
    run: (a) => taskOut(store.cancelTask(store.resolveTask(a.task).id)),
  },
  {
    name: 'reopen_task',
    description: 'Rouvre une tâche terminée ou annulée.',
    inputSchema: obj({ task: str('Id de la tâche') }, ['task']),
    run: (a) => taskOut(store.reopenTask(a.task)),
  },
  {
    name: 'trash_task',
    description: 'Met une tâche à la corbeille (récupérable).',
    inputSchema: obj({ task: TASK_REF }, ['task']),
    run: (a) => taskOut(store.trashTask(store.resolveTask(a.task).id, true)),
  },
  {
    name: 'checklist',
    description: "Gère la checklist d'une tâche : ajouter un élément, cocher / décocher, supprimer.",
    inputSchema: obj(
      {
        action: { type: 'string', enum: ['add', 'check', 'uncheck', 'delete'] },
        task: str("Tâche (pour 'add')"),
        title: str("Texte de l'élément (pour 'add')"),
        item_id: str("Id de l'élément (pour check / uncheck / delete)"),
      },
      ['action'],
    ),
    run: (a) => {
      if (a.action === 'add') return taskOut(store.addChecklistItem(store.resolveTask(a.task).id, a.title));
      if (a.action === 'delete') return taskOut(store.deleteChecklistItem(a.item_id));
      return taskOut(store.updateChecklistItem(a.item_id, { done: a.action === 'check' }));
    },
  },
  {
    name: 'list_projects',
    description: 'Liste des projets avec progression, nombre de tâches ouvertes et temps passé.',
    inputSchema: obj({ area: AREA_REF, status: { type: 'string', enum: ['open', 'completed', 'canceled', 'all'] } }),
    run: (a) => store.listProjects(a).map(projectOut),
  },
  {
    name: 'get_project',
    description: "Détail d'un projet : notes, sections, toutes ses tâches, temps passé.",
    inputSchema: obj({ project: PROJECT_REF }, ['project']),
    run: (a) => {
      const p = store.getProject(a.project, { withTasks: true });
      return { ...projectOut(p), tasks: p.tasks.map(taskOut) };
    },
  },
  {
    name: 'create_project',
    description: 'Crée un projet, éventuellement avec des sections et des tâches.',
    inputSchema: obj(
      { title: str('Titre'), notes: str('Notes'), area: AREA_REF, when: WHEN, deadline: DATE, tags: strList('Tags'), headings: strList('Sections'), tasks: strList('Titres de tâches à créer') },
      ['title'],
    ),
    run: (a) => {
      const p = store.createProject(a);
      return { ...projectOut(p), tasks: p.tasks.map(taskOut) };
    },
  },
  {
    name: 'update_project',
    description: 'Modifie un projet (titre, notes, zone, quand, échéance, tags) ou change son état (complete, cancel, reopen, trash).',
    inputSchema: obj(
      {
        project: PROJECT_REF,
        title: str('Titre'),
        notes: str('Notes'),
        area: AREA_REF,
        when: WHEN,
        deadline: DATE,
        tags: strList('Tags'),
        add_heading: str('Ajoute une section avec ce titre'),
        status: { type: 'string', enum: ['complete', 'cancel', 'reopen', 'trash'], description: "Changer l'état (terminer un projet termine aussi ses tâches restantes)" },
      },
      ['project'],
    ),
    run: ({ project, status, add_heading, ...patch }) => {
      let p = store.resolveProject(project);
      if (Object.keys(patch).length) store.updateProject(p.id, patch);
      if (add_heading) store.addHeading(p.id, add_heading);
      if (status === 'complete') store.setProjectStatus(p.id, 'completed');
      if (status === 'cancel') store.setProjectStatus(p.id, 'canceled');
      if (status === 'reopen') store.setProjectStatus(p.id, 'open');
      if (status === 'trash') store.trashProject(p.id, true);
      return projectOut(store.getProject(p.id));
    },
  },
  {
    name: 'list_areas',
    description: 'Liste des zones (areas) avec leurs projets et tâches ouverts.',
    inputSchema: obj({}),
    run: () => store.listAreas().map((a) => ({ ...a, projects: store.listProjects({ area_id: a.id }).map((p) => p.title) })),
  },
  {
    name: 'create_area',
    description: 'Crée une zone (area), ex. « Travail », « Maison ».',
    inputSchema: obj({ title: str('Nom') }, ['title']),
    run: (a) => store.createArea(a),
  },
  {
    name: 'list_tags',
    description: 'Liste des tags avec le nombre de tâches ouvertes.',
    inputSchema: obj({}),
    run: () => store.listTags(),
  },
  {
    name: 'search',
    description: 'Recherche rapide dans les tâches (titre + notes), projets, zones et tags. Insensible aux accents.',
    inputSchema: obj({ query: str('Texte à chercher'), include_completed: bool('Inclure les tâches terminées (défaut : oui)') }, ['query']),
    run: (a) => {
      const r = store.search(a.query, { include_completed: a.include_completed !== false });
      return { tasks: r.tasks.map(taskOut), projects: r.projects.map(projectOut), areas: r.areas.map((x) => x.title), tags: r.tags.map((x) => x.title) };
    },
  },
  {
    name: 'get_summary',
    description:
      "Résumé de la situation : tâches du jour, en retard, échéances proches, À classer, priorités, temps passé par projet, projets bloqués. Renvoie un texte prêt à lire et des données structurées. Utilise-le pour 'qu'est-ce que j'ai à faire', 'fais-moi un point', etc.",
    inputSchema: obj({ days: num('Période pour les stats de temps et les tâches terminées (défaut 7 jours)') }),
    run: (a) => summarize(store, a),
  },
  {
    name: 'prioritize',
    description:
      "Classe les tâches par priorité (échéances, retard, priorité, tags urgents, ancienneté…) avec les raisons. Sert à décider par quoi commencer. Tu peux ensuite ajuster avec update_task (priority, when).",
    inputSchema: obj({ scope: { type: 'string', enum: ['active', 'today', 'all'], description: 'active (défaut) : disponible maintenant + À classer + échéances à 7 jours' }, project: PROJECT_REF, area: AREA_REF, limit: num('Nombre de tâches (défaut 15)') }),
    run: (a) => prioritize(store, a),
  },
  {
    name: 'start_timer',
    description: "Démarre le minuteur sur une tâche ou un projet (arrête celui en cours s'il y en a un).",
    inputSchema: obj({ task: TASK_REF, project: PROJECT_REF, note: str('Note') }),
    run: (a) => store.startTimer(a),
  },
  {
    name: 'stop_timer',
    description: 'Arrête le minuteur en cours et renvoie la durée enregistrée.',
    inputSchema: obj({}),
    run: () => {
      const r = store.stopTimer();
      return r ? { ...r, duration: humanDuration(r.duration_seconds) } : { message: 'Aucun minuteur en cours' };
    },
  },
  {
    name: 'get_timer',
    description: 'Minuteur en cours (tâche, projet, durée écoulée).',
    inputSchema: obj({}),
    run: () => {
      const r = store.runningTimer();
      return r ? { ...r, elapsed: humanDuration(r.elapsed_seconds) } : { message: 'Aucun minuteur en cours' };
    },
  },
  {
    name: 'log_time',
    description: 'Ajoute du temps passé à la main sur une tâche ou un projet.',
    inputSchema: obj({ minutes: num('Durée en minutes'), task: TASK_REF, project: PROJECT_REF, date: DATE, note: str('Note') }, ['minutes']),
    run: (a) => store.logTime(a),
  },
  {
    name: 'time_report',
    description: 'Temps passé par projet, par jour et par tâche sur une période (défaut : 7 derniers jours).',
    inputSchema: obj({ from: DATE, to: DATE, project: PROJECT_REF }),
    run: (a) => store.timeReport(a),
  },
  {
    name: 'import_things',
    description: "Importe (ou ré-importe sans doublon) les données de Things 3 depuis la base locale du Mac. Chemin optionnel vers main.sqlite.",
    inputSchema: obj({ path: str('Chemin vers main.sqlite (optionnel)') }),
    run: (a) => {
      const file = a.path || findThingsDatabase();
      return { file, ...importThings(store.db, file) };
    },
  },
];

// ---------- Outils v2 : rapport du jour, matrice, focus, IA locale, réglages ----------
TOOLS.push(
  {
    name: 'daily_report',
    description: 'Rapport de productivité d’une journée : score /100, tâches terminées, temps par projet et mission, sessions focus, activité, comparaison avec la moyenne sur 7 jours, conseils.',
    inputSchema: obj({ date: str('YYYY-MM-DD (défaut : aujourd’hui)') }),
    run: (a) => dailyReport(store, { date: a.date }),
  },
  {
    name: 'eisenhower_matrix',
    description: 'Classe les tâches disponibles en matrice urgent / important : do (faire maintenant), plan (planifier), delegate (déléguer ou expédier), later (plus tard).',
    inputSchema: obj({}),
    run: () => Object.fromEntries(Object.entries(eisenhower(store)).map(([k, list]) => [k, list.slice(0, 15).map((t) => ({ id: t.id, title: t.title, project: t.project_title, area: t.area_title, deadline: t.deadline, score: t.score, reasons: t.reasons }))])),
  },
  {
    name: 'start_focus',
    description: 'Démarre une session focus (Pomodoro) sur une tâche, une mission ou un projet. Une notification Mac signale la fin et propose une pause.',
    inputSchema: obj({ task: TASK_REF, project: PROJECT_REF, area: AREA_REF, minutes: num('Durée (défaut : réglage, 25 min)') }),
    run: (a) => store.startTimer({ ...a, focus_minutes: Number(a.minutes) || store.getSettings().focus_minutes || 25 }),
  },
  {
    name: 'ai_briefing',
    description: "Briefing du matin ou bilan du soir rédigé par l'IA locale d'Ordo (Qwen via Ollama), avec citation du jour. Renvoie le dernier du jour, ou le génère (peut prendre quelques minutes).",
    inputSchema: obj({ kind: { type: 'string', enum: ['morning', 'evening'], description: 'morning = briefing, evening = bilan + prévision de demain' }, regenerate: bool('Forcer une nouvelle génération') }),
    run: async (a) => {
      const kind = a.kind || 'morning';
      const existing = ai.latestReport(store, { day: store.today(), kind });
      const r = existing && !a.regenerate && existing.status !== 'running' ? existing : await ai.generateReport(store, { kind, force: !!a.regenerate, wait: true });
      return { status: r.status, content: r.content, suggestions: r.suggestions, applied_by_autopilot: r.applied, error: r.error || undefined };
    },
  },
  {
    name: 'ai_command',
    description: "Demande en langage naturel exécutée par l'IA locale d'Ordo (créer, replanifier, terminer, ranger des tâches…). Les changements sont marqués « IA » et annulables (ai_undo).",
    inputSchema: obj({ text: str('La demande, ex. « reporte tout le projet Maison à lundi »') }, ['text']),
    run: (a) => ai.runCommand(store, a.text),
  },
  {
    name: 'ai_actions',
    description: "Historique des actions faites par l'IA dans Ordo (pilote automatique, commandes, dictée, agent), avec leur lot pour annuler.",
    inputSchema: obj({ limit: num('Nombre (défaut 30)') }),
    run: (a) => ai.listActions(store, { limit: a.limit || 30 }),
  },
  {
    name: 'ai_undo',
    description: "Annule une action de l'IA (id) ou tout un lot (batch).",
    inputSchema: obj({ id: num("Id d'une action"), batch: str('Lot entier') }),
    run: (a) => ai.undoActions(store, a),
  },
  {
    name: 'quote_of_day',
    description: 'Citation du jour : productivité le matin, repos le soir.',
    inputSchema: obj({ kind: { type: 'string', enum: ['morning', 'evening'] } }),
    run: (a) => quoteOfDay(store.today(), a.kind || 'morning'),
  },
  {
    name: 'get_settings',
    description: 'Réglages d’Ordo : notifications, rappels de priorités, pauses, focus, horaires calmes, capteur d’activité, IA locale.',
    inputSchema: obj({}),
    run: () => store.getSettings(),
  },
  {
    name: 'update_settings',
    description: 'Modifie des réglages d’Ordo (mêmes clés que get_settings), ex. { "break_after_minutes": 45 }.',
    inputSchema: { type: 'object', additionalProperties: true },
    run: (a) => store.updateSettings(a),
  },
);

const byName = new Map(TOOLS.map((t) => [t.name, t]));

async function handle(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'ordo', title: 'Ordo — tâches et projets', version: VERSION },
        instructions:
          "Ordo est le gestionnaire de tâches de l'utilisateur (inspiré de Things : À classer (vue inbox), Aujourd'hui, À venir, À tout moment, Un jour, Archive (vue logbook), tags). Organisation : un « projet » (paramètre area, ex. un client, un bien, l’administratif) contient des « missions » (paramètre project), qui contiennent des tâches. Utilise get_summary pour faire un point, prioritize ou eisenhower_matrix pour décider quoi faire, daily_report pour la productivité, et les minuteurs / start_focus pour le temps passé. Tout ce que tu crées ou modifies est marqué « IA » dans l'app. Réponds en français.",
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
    case 'tools/call': {
      const tool = byName.get(params?.name);
      if (!tool) throw Object.assign(new Error(`Outil inconnu : ${params?.name}`), { code: -32602 });
      try {
        const result = await tool.run(params.arguments || {});
        const text = typeof result?.text === 'string' && params.name === 'get_summary' ? `${result.text}\n\n---\nDonnées :\n${JSON.stringify({ ...result, text: undefined }, null, 2)}` : JSON.stringify(result, null, 2);
        return { content: [{ type: 'text', text }] };
      } catch (e) {
        return { content: [{ type: 'text', text: `Erreur : ${e.message}` }], isError: true };
      }
    }
    case 'resources/list':
      return { resources: [] };
    case 'prompts/list':
      return { prompts: [] };
    default:
      if (id === undefined) return undefined; // notification
      throw Object.assign(new Error(`Méthode inconnue : ${method}`), { code: -32601 });
  }
}

const write = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  const messages = Array.isArray(msg) ? msg : [msg];
  for (const m of messages) {
    handle(m)
      .then((result) => {
        if (m.id !== undefined && m.id !== null && result !== undefined) write({ jsonrpc: '2.0', id: m.id, result });
      })
      .catch((e) => {
        if (m.id !== undefined) write({ jsonrpc: '2.0', id: m.id, error: { code: typeof e.code === 'number' ? e.code : -32603, message: e.message } });
      });
  }
});
// Laisse le temps aux réponses en cours (ex. IA) avant de quitter.
let pendingClose = false;
rl.on('close', () => {
  pendingClose = true;
  setTimeout(() => process.exit(0), 200);
});
