// Vérifie l'import avec une base qui reproduit le schéma de Things 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.js';
import { createStore } from '../src/store.js';
import { importThings, thingsDate, thingsTime } from '../src/import-things.js';

const pack = (y, m, d) => (y << 16) | (m << 12) | (d << 7);

function makeThingsDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'things-fixture-'));
  const file = path.join(dir, 'main.sqlite');
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE TMArea (uuid TEXT PRIMARY KEY, title TEXT, visible INTEGER, "index" INTEGER);
    CREATE TABLE TMTag (uuid TEXT PRIMARY KEY, title TEXT, shortcut TEXT, usedDate REAL, parent TEXT, "index" INTEGER);
    CREATE TABLE TMTask (uuid TEXT PRIMARY KEY, leavesTombstone INTEGER, creationDate REAL, userModificationDate REAL, type INTEGER, status INTEGER,
      stopDate REAL, trashed INTEGER, title TEXT, notes TEXT, notesSync INTEGER, cachedTags BLOB, start INTEGER, startDate INTEGER, startBucket INTEGER,
      reminderTime INTEGER, lastReminderInteractionDate REAL, deadline INTEGER, deadlineSuppressionDate INTEGER, t2_deadlineOffset INTEGER,
      "index" INTEGER, todayIndex INTEGER, todayIndexReferenceDate INTEGER, area TEXT, project TEXT, heading TEXT, contact TEXT,
      untrashedLeafActionsCount INTEGER, openUntrashedLeafActionsCount INTEGER, checklistItemsCount INTEGER, openChecklistItemsCount INTEGER,
      rt1_repeatingTemplate TEXT, rt1_recurrenceRule BLOB, rt1_instanceCreationStartDate INTEGER, rt1_instanceCreationPaused INTEGER,
      rt1_instanceCreationCount INTEGER, rt1_afterCompletionReferenceDate INTEGER, rt1_nextInstanceStartDate INTEGER, experimental BLOB, repeater BLOB, repeaterMigrationDate REAL);
    CREATE TABLE TMTaskTag (tasks TEXT, tags TEXT);
    CREATE TABLE TMChecklistItem (uuid TEXT PRIMARY KEY, userModificationDate REAL, creationDate REAL, title TEXT, status INTEGER, stopDate REAL, "index" INTEGER, task TEXT, leavesTombstone INTEGER);
  `);
  const now = Date.now() / 1000;
  db.prepare(`INSERT INTO TMArea VALUES ('A1', 'Travail', 1, 0)`).run();
  db.prepare(`INSERT INTO TMTag (uuid, title, parent, "index") VALUES ('G1', 'Urgent', NULL, 0), ('G2', 'Appels', NULL, 1)`).run();
  const ins = db.prepare(`INSERT INTO TMTask (uuid, type, status, trashed, title, notes, start, startDate, startBucket, reminderTime, deadline, "index", area, project, heading, creationDate, userModificationDate, stopDate, rt1_repeatingTemplate, rt1_recurrenceRule)
    VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const rule = '<?xml version="1.0"?><plist><dict><key>fa</key><integer>2</integer><key>fu</key><integer>256</integer></dict></plist>';
  ins.run('P1', 1, 0, 'Lancer le site', '<note xml:space="preserve">Notes &amp; idées</note>', 1, null, 0, null, pack(2026, 12, 15), 0, 'A1', null, null, now, now, null, null, null);
  ins.run('H1', 2, 0, 'Design', '', 1, null, 0, null, null, 0, null, 'P1', null, now, now, null, null, null);
  ins.run('T1', 0, 0, 'Faire la maquette', 'détails', 1, pack(2026, 11, 26), 1, (9 << 26) | (30 << 20), pack(2026, 11, 28), 1, null, null, 'H1', now, now, null, null, null);
  ins.run('T2', 0, 0, 'Idée en vrac', '', 0, null, 0, null, null, 2, null, null, null, now, now, null, null, null);
  ins.run('T3', 0, 3, 'Déjà fait', '', 1, null, 0, null, null, 3, 'A1', null, null, now, now, now, null, null);
  ins.run('T4', 0, 0, 'Un jour peut-être', '', 2, null, 0, null, null, 4, null, null, null, now, now, null, null, null);
  ins.run('R0', 0, 0, 'Sport (modèle)', '', 2, null, 0, null, null, 5, null, null, null, now, now, null, null, rule);
  ins.run('R1', 0, 0, 'Sport', '', 1, pack(2026, 11, 27), 0, null, null, 6, null, null, null, now, now, null, 'R0', null);
  db.prepare(`INSERT INTO TMTaskTag VALUES ('T1', 'G1'), ('T1', 'G2'), ('P1', 'G2')`).run();
  db.prepare(`INSERT INTO TMChecklistItem (uuid, title, status, "index", task) VALUES ('C1', 'Couleurs', 3, 0, 'T1'), ('C2', 'Typo', 0, 1, 'T1')`).run();
  db.close();
  return file;
}

test('Conversion des dates et heures Things', () => {
  assert.equal(thingsDate(pack(2026, 3, 9)), '2026-03-09');
  assert.equal(thingsTime((14 << 26) | (5 << 20)), '14:05');
  assert.equal(thingsDate(null), null);
});

test('Import complet puis ré-import sans doublon', () => {
  const file = makeThingsDb();
  const store = createStore(openDb(':memory:'));
  const stats = importThings(store.db, file);
  assert.equal(stats.tasks, 5);
  assert.equal(stats.skipped_repeat_templates, 1);
  assert.equal(stats.projects, 1);
  const p = store.getProject('Lancer le site', { withTasks: true });
  assert.equal(p.area_title, 'Travail');
  assert.equal(p.notes, 'Notes & idées');
  assert.equal(p.deadline, '2026-12-15');
  assert.deepEqual(p.tags, ['Appels']);
  const t1 = p.tasks.find((t) => t.title === 'Faire la maquette');
  assert.equal(t1.heading_title, 'Design');
  assert.equal(t1.start_date, '2026-11-26');
  assert.equal(t1.evening, true);
  assert.equal(t1.reminder, '09:30');
  assert.deepEqual(t1.tags, ['Appels', 'Urgent']);
  assert.deepEqual(t1.checklist.map((c) => c.done), [true, false]);
  assert.equal(store.listTasks({ view: 'inbox' })[0].title, 'Idée en vrac');
  assert.equal(store.listTasks({ view: 'someday' })[0].title, 'Un jour peut-être');
  assert.equal(store.listTasks({ view: 'logbook' })[0].title, 'Déjà fait');
  const sport = store.resolveTask('Sport');
  assert.deepEqual(sport.repeat, { every: 2, unit: 'week' });

  importThings(store.db, file);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c, 5);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS c FROM checklist_items').get().c, 2);
});
