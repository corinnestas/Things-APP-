// Ouverture et schéma de la base SQLite d'Ordo (module node:sqlite intégré, aucune dépendance).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function dataDir() {
  return process.env.ORDO_DATA_DIR || path.join(os.homedir(), '.ordo');
}

export function defaultDbPath() {
  return process.env.ORDO_DB || path.join(dataDir(), 'ordo.sqlite');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  ext_id TEXT UNIQUE,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  area_id TEXT REFERENCES areas(id) ON DELETE SET NULL,
  start TEXT NOT NULL DEFAULT 'anytime',      -- anytime | someday
  start_date TEXT,                             -- YYYY-MM-DD
  deadline TEXT,                               -- YYYY-MM-DD
  status TEXT NOT NULL DEFAULT 'open',         -- open | completed | canceled
  completed_at TEXT,
  trashed INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  ext_id TEXT UNIQUE,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS headings (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  ext_id TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  area_id TEXT REFERENCES areas(id) ON DELETE SET NULL,
  heading_id TEXT REFERENCES headings(id) ON DELETE SET NULL,
  start TEXT NOT NULL DEFAULT 'inbox',         -- inbox | anytime | someday
  start_date TEXT,                             -- YYYY-MM-DD (planifié / aujourd'hui)
  evening INTEGER NOT NULL DEFAULT 0,
  deadline TEXT,                               -- YYYY-MM-DD
  reminder TEXT,                               -- HH:MM (le jour de start_date)
  priority INTEGER NOT NULL DEFAULT 0,         -- 0 aucune, 1 basse, 2 moyenne, 3 haute
  repeat TEXT,                                 -- JSON {"every":1,"unit":"day|week|month|year"}
  status TEXT NOT NULL DEFAULT 'open',         -- open | completed | canceled
  completed_at TEXT,
  trashed INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  ext_id TEXT UNIQUE,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS tasks_area ON tasks(area_id);
CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status, trashed);
CREATE INDEX IF NOT EXISTS tasks_start_date ON tasks(start_date);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL UNIQUE COLLATE NOCASE,
  parent_id TEXT REFERENCES tags(id) ON DELETE SET NULL,
  ext_id TEXT UNIQUE
);

-- Tags posés sur une tâche ou un projet (item_id = id de tâche ou de projet).
CREATE TABLE IF NOT EXISTS item_tags (
  item_id TEXT NOT NULL,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, tag_id)
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  ext_id TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS checklist_task ON checklist_items(task_id);

CREATE TABLE IF NOT EXISTS time_entries (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,                    -- ISO 8601
  ended_at TEXT,                               -- NULL = minuteur en cours
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS time_project ON time_entries(project_id);
CREATE INDEX IF NOT EXISTS time_started ON time_entries(started_at);

-- Réglages (notifications, focus, capteur…) : clé → valeur JSON.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Capteur d'activité : un échantillon par minute (app au premier plan, inactivité).
CREATE TABLE IF NOT EXISTS activity (
  minute TEXT PRIMARY KEY,                     -- ISO, arrondi à la minute
  app TEXT,
  idle INTEGER NOT NULL DEFAULT 0
);

-- Rapports générés par l'IA locale (briefing du matin, bilan du soir).
CREATE TABLE IF NOT EXISTS ai_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,                          -- morning | evening
  status TEXT NOT NULL,                        -- running | done | fallback | error
  model TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  content TEXT,
  suggestions TEXT,                            -- JSON [{task_id, title, action, reason, applied}]
  error TEXT
);
CREATE INDEX IF NOT EXISTS ai_reports_day ON ai_reports(day, kind);

-- Journal des actions faites par l'IA (pour l'historique et l'annulation).
CREATE TABLE IF NOT EXISTS ai_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  batch TEXT NOT NULL,                         -- regroupe les actions d'une même commande
  source TEXT NOT NULL,                        -- commande | pilote | dictee | agent | suggestion
  kind TEXT NOT NULL,                          -- create | update | complete | trash | create_project | create_area
  item_id TEXT,
  label TEXT NOT NULL,
  before TEXT,                                 -- JSON de l'état avant (pour annuler)
  undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ai_actions_batch ON ai_actions(batch);

-- Notifications envoyées (pour l'historique et l'affichage dans l'app).
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  task_id TEXT,
  dedupe TEXT UNIQUE
);
`;

// Colonnes ajoutées après la première version : ajoutées à la volée si absentes.
const MIGRATIONS = [
  ['areas', 'color', "TEXT"],
  ['areas', 'notes', "TEXT NOT NULL DEFAULT ''"],
  ['projects', 'color', 'TEXT'],
  ['time_entries', 'kind', "TEXT NOT NULL DEFAULT 'work'"], // work | focus
  ['time_entries', 'planned_minutes', 'INTEGER'],
  ['time_entries', 'area_id', 'TEXT'],
  ['tasks', 'ai_origin', 'TEXT'],          // NULL = écrit par l'utilisateur ; sinon dictee | agent | briefing | commande
  ['tasks', 'ai_reason', 'TEXT'],          // pourquoi l'IA a créé / modifié la tâche
  ['tasks', 'ai_touched_at', 'TEXT'],      // dernière modification faite par l'IA
  ['projects', 'ai_origin', 'TEXT'],
  ['areas', 'ai_origin', 'TEXT'],
];

function migrate(db) {
  for (const [table, col, type] of MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}

export function openDb(file = defaultDbPath()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}
