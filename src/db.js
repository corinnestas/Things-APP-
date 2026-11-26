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
`;

export function openDb(file = defaultDbPath()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}
