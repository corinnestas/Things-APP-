// Import des données de Things 3 (base SQLite locale sur Mac) dans Ordo.
// Usage : node src/import-things.js [chemin/vers/main.sqlite]
// Sans chemin, la base de Things est cherchée à son emplacement habituel.
// Ré-importer est sans risque : chaque élément garde l'identifiant Things et est mis à jour au lieu d'être dupliqué.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb } from './db.js';

const CONTAINER = path.join(os.homedir(), 'Library', 'Group Containers', 'JLMPQHK86H.com.culturedcode.ThingsMac');

export function findThingsDatabase() {
  const candidates = [];
  if (fs.existsSync(CONTAINER)) {
    let entries;
    try {
      entries = fs.readdirSync(CONTAINER);
    } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EACCES') {
        throw new Error(
          "macOS bloque l'accès aux données de Things. Ouvre Réglages Système → Confidentialité et sécurité → Accès complet au disque, autorise Terminal (ou l'app qui lance Ordo), puis relance Ordo.",
        );
      }
      throw e;
    }
    for (const entry of entries) {
      if (entry.startsWith('ThingsData-')) {
        candidates.push(path.join(CONTAINER, entry, 'Things Database.thingsdatabase', 'main.sqlite'));
      }
    }
    candidates.push(path.join(CONTAINER, 'Things Database.thingsdatabase', 'main.sqlite'));
  }
  const found = candidates.filter((p) => fs.existsSync(p));
  if (!found.length) {
    throw new Error(
      `Base Things introuvable dans ${CONTAINER}. Indique le chemin de main.sqlite, ou autorise l'accès aux données de Things (Réglages Système → Confidentialité et sécurité → Accès complet au disque pour Terminal).`,
    );
  }
  // La plus récemment modifiée.
  return found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}

// Copie la base (avec ses fichiers -wal/-shm) pour lire un état cohérent sans gêner Things.
function snapshot(file) {
  try {
    fs.accessSync(file, fs.constants.R_OK);
  } catch {
    throw new Error(`Impossible de lire ${file}. Autorise l'accès complet au disque pour Terminal (Réglages Système → Confidentialité et sécurité), puis réessaie.`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ordo-things-'));
  const dest = path.join(dir, 'main.sqlite');
  fs.copyFileSync(file, dest);
  for (const suffix of ['-wal', '-shm']) if (fs.existsSync(file + suffix)) fs.copyFileSync(file + suffix, dest + suffix);
  return { dest, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// Things 3.15+ stocke les dates comme entiers « empaquetés » (année<<16 | mois<<12 | jour<<7).
export function thingsDate(v) {
  if (v == null || v === 0) return null;
  const n = Number(v);
  if (n < 500000000) {
    const y = (n & 134152192) >> 16;
    const m = (n & 61440) >> 12;
    const d = (n & 3968) >> 7;
    if (!y || !m || !d) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  // Anciennes versions : horodatage Unix.
  return new Date(n * 1000).toLocaleDateString('sv-SE');
}

export function thingsTime(v) {
  if (v == null || v === 0) return null;
  const n = Number(v);
  const h = (n & 2080374784) >> 26;
  const m = (n & 66060288) >> 20;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const ts = (v) => (v ? new Date(Number(v) * 1000).toISOString() : null);

function cleanNotes(n) {
  if (!n) return '';
  let s = String(n);
  if (s.startsWith('<note')) {
    s = s.replace(/^<note[^>]*>/, '').replace(/<\/note>\s*$/, '');
    s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  return s;
}

// Règle de répétition Things (plist XML) → { every, unit }.
function parseRecurrence(rule) {
  if (!rule) return null;
  const text = Buffer.isBuffer(rule) || rule instanceof Uint8Array ? Buffer.from(rule).toString('utf8') : String(rule);
  const fu = text.match(/<key>fu<\/key>\s*<integer>(\d+)<\/integer>/);
  const fa = text.match(/<key>fa<\/key>\s*<integer>(\d+)<\/integer>/);
  if (!fu) return null;
  const unit = { 16: 'day', 256: 'week', 8: 'month', 4: 'year' }[Number(fu[1])];
  if (!unit) return null;
  return { every: fa ? Number(fa[1]) || 1 : 1, unit };
}

const STATUS = { 0: 'open', 2: 'canceled', 3: 'completed' };
const START = { 0: 'inbox', 1: 'anytime', 2: 'someday' };

export function importThings(target, thingsPath = findThingsDatabase(), log = () => {}) {
  const snap = snapshot(thingsPath);
  const src = new DatabaseSync(snap.dest, { readOnly: true });
  try {
    return doImport(target, src, log);
  } finally {
    src.close();
    snap.cleanup();
  }
}

function columns(src, table) {
  return new Set(src.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
}

function doImport(db, src, log) {
  const taskCols = columns(src, 'TMTask');
  const headingCol = taskCols.has('heading') ? 'heading' : taskCols.has('actionGroup') ? 'actionGroup' : null;
  const col = (name, fallback = 'NULL') => (taskCols.has(name) ? `"${name}"` : fallback);

  const stats = { areas: 0, tags: 0, projects: 0, headings: 0, tasks: 0, checklist_items: 0, skipped_repeat_templates: 0 };
  const idOf = (table, ext) => (ext ? db.prepare(`SELECT id FROM ${table} WHERE ext_id = ?`).get(ext)?.id ?? null : null);

  db.exec('BEGIN');
  try {
    // Zones
    for (const a of src.prepare('SELECT uuid, title, "index" AS idx FROM TMArea').all()) {
      db.prepare(
        `INSERT INTO areas (id, title, position, ext_id, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(ext_id) DO UPDATE SET title = excluded.title, position = excluded.position`,
      ).run(randomUUID(), a.title || 'Sans titre', a.idx ?? 0, a.uuid, new Date().toISOString());
      stats.areas++;
    }

    // Tags (deux passes pour les parents)
    const tags = src.prepare('SELECT uuid, title, parent FROM TMTag').all();
    for (const t of tags) {
      if (!t.title) continue;
      const existing = db.prepare('SELECT id FROM tags WHERE ext_id = ? OR title = ? COLLATE NOCASE').get(t.uuid, t.title);
      if (existing) db.prepare('UPDATE tags SET title = ?, ext_id = ? WHERE id = ?').run(t.title, t.uuid, existing.id);
      else db.prepare('INSERT INTO tags (id, title, ext_id) VALUES (?, ?, ?)').run(randomUUID(), t.title, t.uuid);
      stats.tags++;
    }
    for (const t of tags) if (t.parent) db.prepare('UPDATE tags SET parent_id = ? WHERE ext_id = ?').run(idOf('tags', t.parent), t.uuid);

    const rows = src
      .prepare(
        `SELECT uuid, title, notes, type, status, trashed, start, startDate, deadline, stopDate, creationDate, userModificationDate,
                area, project, ${headingCol ? `"${headingCol}"` : 'NULL'} AS heading, "index" AS idx,
                ${col('startBucket', '0')} AS startBucket, ${col('reminderTime')} AS reminderTime,
                ${col('rt1_recurrenceRule')} AS rule, ${col('rt1_repeatingTemplate')} AS template
         FROM TMTask`,
      )
      .all();

    const rules = new Map();
    for (const r of rows) if (r.rule) rules.set(r.uuid, parseRecurrence(r.rule));

    // Projets
    for (const r of rows.filter((x) => x.type === 1)) {
      const start = START[r.start] === 'someday' ? 'someday' : 'anytime';
      db.prepare(
        `INSERT INTO projects (id, title, notes, area_id, start, start_date, deadline, status, completed_at, trashed, position, ext_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(ext_id) DO UPDATE SET title = excluded.title, notes = excluded.notes, area_id = excluded.area_id, start = excluded.start,
           start_date = excluded.start_date, deadline = excluded.deadline, status = excluded.status, completed_at = excluded.completed_at,
           trashed = excluded.trashed, position = excluded.position, updated_at = excluded.updated_at`,
      ).run(
        randomUUID(), r.title || 'Sans titre', cleanNotes(r.notes), idOf('areas', r.area), start, thingsDate(r.startDate), thingsDate(r.deadline),
        STATUS[r.status] || 'open', ts(r.stopDate), r.trashed ? 1 : 0, r.idx ?? 0, r.uuid, ts(r.creationDate), ts(r.userModificationDate),
      );
      stats.projects++;
    }

    // Sections (headings)
    const headingProject = new Map();
    for (const r of rows.filter((x) => x.type === 2)) {
      const pid = idOf('projects', r.project);
      if (!pid) continue;
      headingProject.set(r.uuid, r.project);
      db.prepare(
        `INSERT INTO headings (id, project_id, title, position, ext_id) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(ext_id) DO UPDATE SET project_id = excluded.project_id, title = excluded.title, position = excluded.position`,
      ).run(randomUUID(), pid, r.title || 'Sans titre', r.idx ?? 0, r.uuid);
      stats.headings++;
    }

    // Tâches
    for (const r of rows.filter((x) => x.type === 0)) {
      if (r.rule) {
        // Modèle de répétition : Things en crée des instances, ce sont elles qu'on importe.
        stats.skipped_repeat_templates++;
        continue;
      }
      const projectExt = r.project || (r.heading ? headingProject.get(r.heading) : null);
      const projectId = idOf('projects', projectExt);
      const repeat = r.template ? rules.get(r.template) : null;
      const status = STATUS[r.status] || 'open';
      db.prepare(
        `INSERT INTO tasks (id, title, notes, project_id, area_id, heading_id, start, start_date, evening, deadline, reminder, repeat, status, completed_at, trashed, position, ext_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(ext_id) DO UPDATE SET title = excluded.title, notes = excluded.notes, project_id = excluded.project_id, area_id = excluded.area_id,
           heading_id = excluded.heading_id, start = excluded.start, start_date = excluded.start_date, evening = excluded.evening, deadline = excluded.deadline,
           reminder = excluded.reminder, repeat = excluded.repeat, status = excluded.status, completed_at = excluded.completed_at, trashed = excluded.trashed,
           position = excluded.position, updated_at = excluded.updated_at`,
      ).run(
        randomUUID(), r.title || 'Sans titre', cleanNotes(r.notes), projectId, projectId ? null : idOf('areas', r.area),
        idOf('headings', r.heading), START[r.start] || 'anytime', thingsDate(r.startDate), r.startBucket === 1 ? 1 : 0,
        thingsDate(r.deadline), thingsTime(r.reminderTime), repeat && status === 'open' ? JSON.stringify(repeat) : null,
        status, ts(r.stopDate), r.trashed ? 1 : 0, r.idx ?? 0, r.uuid, ts(r.creationDate), ts(r.userModificationDate),
      );
      stats.tasks++;
    }

    // Checklists
    const clCols = columns(src, 'TMChecklistItem');
    if (clCols.size) {
      for (const c of src.prepare('SELECT uuid, title, status, "index" AS idx, task FROM TMChecklistItem').all()) {
        const taskId = idOf('tasks', c.task);
        if (!taskId) continue;
        db.prepare(
          `INSERT INTO checklist_items (id, task_id, title, done, position, ext_id) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(ext_id) DO UPDATE SET task_id = excluded.task_id, title = excluded.title, done = excluded.done, position = excluded.position`,
        ).run(randomUUID(), taskId, c.title || '', c.status === 3 || c.status === 2 ? 1 : 0, c.idx ?? 0, c.uuid);
        stats.checklist_items++;
      }
    }

    // Tags des tâches et projets
    for (const tt of src.prepare('SELECT tasks, tags FROM TMTaskTag').all()) {
      const item = idOf('tasks', tt.tasks) || idOf('projects', tt.tasks);
      const tag = idOf('tags', tt.tags);
      if (item && tag) db.prepare('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)').run(item, tag);
    }

    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  log(`Import terminé : ${JSON.stringify(stats)}`);
  return stats;
}

// Exécution en ligne de commande
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    const file = process.argv[2] || findThingsDatabase();
    console.log(`Lecture de ${file}`);
    const stats = importThings(openDb(), file, console.log);
    console.log(`✅ ${stats.tasks} tâches, ${stats.projects} projets, ${stats.areas} zones, ${stats.tags} tags, ${stats.checklist_items} éléments de checklist importés.`);
  } catch (e) {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  }
}
