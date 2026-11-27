// Toute la logique métier d'Ordo : tâches, projets, zones, tags, checklists, minuteurs.
// Utilisée à la fois par le serveur web et par le serveur MCP.
import { randomUUID } from 'node:crypto';
import { today, addDays, addMonths, isIsoDate, resolveDay } from './dates.js';

const now = () => new Date().toISOString();

export class NotFound extends Error {}

export function normalize(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function createStore(db) {
  const q = (sql) => db.prepare(sql);
  const all = (sql, ...p) => q(sql).all(...p);
  const get = (sql, ...p) => q(sql).get(...p);
  const run = (sql, ...p) => q(sql).run(...p);

  function tx(fn) {
    db.exec('BEGIN');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  // ---------- Résolution par id ou par nom ----------
  function findBy(table, ref, label) {
    if (ref == null || ref === '') return null;
    const byId = get(`SELECT * FROM ${table} WHERE id = ?`, ref);
    if (byId) return byId;
    const rows = all(`SELECT * FROM ${table}` + (table === 'projects' ? ' WHERE trashed = 0' : ''));
    const n = normalize(ref);
    const exact = rows.filter((r) => normalize(r.title) === n);
    if (exact.length) {
      // On préfère un projet ouvert s'il y en a plusieurs du même nom.
      return exact.find((r) => !r.status || r.status === 'open') || exact[0];
    }
    const partial = rows.filter((r) => normalize(r.title).includes(n));
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) {
      throw new Error(`${label} ambigu : « ${ref} » correspond à ${partial.map((r) => `« ${r.title} »`).join(', ')}`);
    }
    throw new NotFound(`${label} introuvable : « ${ref} »`);
  }
  const resolveProject = (ref) => findBy('projects', ref, 'Projet');
  const resolveArea = (ref) => findBy('areas', ref, 'Zone');

  function resolveHeading(ref, projectId) {
    if (ref == null || ref === '') return null;
    const byId = get('SELECT * FROM headings WHERE id = ?', ref);
    if (byId) return byId;
    if (!projectId) throw new Error('Une section (heading) doit appartenir à un projet');
    const rows = all('SELECT * FROM headings WHERE project_id = ?', projectId);
    const h = rows.find((r) => normalize(r.title) === normalize(ref));
    if (!h) throw new NotFound(`Section introuvable : « ${ref} »`);
    return h;
  }

  // ---------- Tags ----------
  function ensureTag(title) {
    const t = String(title).trim().replace(/^#/, '');
    if (!t) return null;
    const existing = get('SELECT * FROM tags WHERE title = ? COLLATE NOCASE', t);
    if (existing) return existing;
    const id = randomUUID();
    run('INSERT INTO tags (id, title) VALUES (?, ?)', id, t);
    return get('SELECT * FROM tags WHERE id = ?', id);
  }

  function setItemTags(itemId, tags) {
    run('DELETE FROM item_tags WHERE item_id = ?', itemId);
    for (const name of tags || []) {
      const tag = ensureTag(name);
      if (tag) run('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)', itemId, tag.id);
    }
  }

  function listTags() {
    return all(`
      SELECT t.*, (SELECT COUNT(*) FROM item_tags it JOIN tasks k ON k.id = it.item_id
                   WHERE it.tag_id = t.id AND k.status = 'open' AND k.trashed = 0) AS open_count
      FROM tags t ORDER BY t.title COLLATE NOCASE`);
  }

  function updateTag(id, patch) {
    const tag = get('SELECT * FROM tags WHERE id = ?', id);
    if (!tag) throw new NotFound('Tag introuvable');
    if (patch.title) run('UPDATE tags SET title = ? WHERE id = ?', patch.title.trim(), id);
    if ('parent_id' in patch) run('UPDATE tags SET parent_id = ? WHERE id = ?', patch.parent_id || null, id);
    return get('SELECT * FROM tags WHERE id = ?', id);
  }

  function deleteTag(id) {
    run('DELETE FROM tags WHERE id = ?', id);
    return { ok: true };
  }

  // ---------- « Quand » (Inbox / Aujourd'hui / Ce soir / date / À tout moment / Un jour) ----------
  function parseWhen(when) {
    if (when === undefined) return undefined;
    if (when === null || when === '') return { start: 'anytime', start_date: null, evening: 0 };
    const s = normalize(when).trim();
    if (s === 'inbox' || s === 'boite de reception') return { start: 'inbox', start_date: null, evening: 0 };
    if (['anytime', 'a tout moment', 'nimporte quand'].includes(s)) return { start: 'anytime', start_date: null, evening: 0 };
    if (['someday', 'un jour', 'plus tard'].includes(s)) return { start: 'someday', start_date: null, evening: 0 };
    if (['evening', 'this evening', 'ce soir', 'soir'].includes(s)) return { start: 'anytime', start_date: today(), evening: 1 };
    return { start: 'anytime', start_date: resolveDay(when), evening: 0 };
  }

  // ---------- Décoration des tâches (tags, checklist, projet…) ----------
  function decorate(rows) {
    if (!rows.length) return rows;
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const tagRows = all(
      `SELECT it.item_id, t.title FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id IN (${ph}) ORDER BY t.title`,
      ...ids,
    );
    const checkRows = all(
      `SELECT * FROM checklist_items WHERE task_id IN (${ph}) ORDER BY position, rowid`,
      ...ids,
    );
    const running = get('SELECT task_id FROM time_entries WHERE ended_at IS NULL');
    const timeRows = all(
      `SELECT task_id, SUM((julianday(COALESCE(ended_at, ?)) - julianday(started_at)) * 86400) AS secs
       FROM time_entries WHERE task_id IN (${ph}) GROUP BY task_id`,
      now(),
      ...ids,
    );
    const tags = {};
    for (const r of tagRows) (tags[r.item_id] ||= []).push(r.title);
    const checks = {};
    for (const r of checkRows) (checks[r.task_id] ||= []).push({ ...r, done: !!r.done });
    const secs = Object.fromEntries(timeRows.map((r) => [r.task_id, Math.round(r.secs || 0)]));
    const t = today();
    return rows.map((r) => ({
      ...r,
      evening: !!r.evening,
      trashed: !!r.trashed,
      repeat: r.repeat ? JSON.parse(r.repeat) : null,
      tags: tags[r.id] || [],
      checklist: checks[r.id] || [],
      time_spent_seconds: secs[r.id] || 0,
      timer_running: running?.task_id === r.id,
      overdue: !!(r.deadline && r.deadline < t && r.status === 'open'),
    }));
  }

  const TASK_SELECT = `
    SELECT k.*, p.title AS project_title, COALESCE(a.title, pa.title) AS area_title,
           h.title AS heading_title, h.position AS heading_position
    FROM tasks k
    LEFT JOIN projects p ON p.id = k.project_id
    LEFT JOIN areas a ON a.id = k.area_id
    LEFT JOIN areas pa ON pa.id = p.area_id
    LEFT JOIN headings h ON h.id = k.heading_id`;

  // Une tâche est « active » si elle est ouverte, pas à la corbeille, et que son projet ne l'est pas non plus.
  const ACTIVE = `k.status = 'open' AND k.trashed = 0 AND (p.id IS NULL OR (p.trashed = 0 AND p.status = 'open'))`;
  // Les tâches d'un projet « Un jour » ou planifié plus tard ne sont pas disponibles.
  const PROJECT_AVAILABLE = `(p.id IS NULL OR (p.start = 'anytime' AND (p.start_date IS NULL OR p.start_date <= $today)))`;

  function listTasks(opts = {}) {
    const t = today();
    const params = { $today: t };
    const where = [];
    let order = 'k.position, k.created_at';
    const view = opts.view || (opts.project_id || opts.project ? 'project' : opts.area_id || opts.area ? 'area' : opts.tag ? 'tag' : 'anytime');

    switch (view) {
      case 'inbox':
        where.push(ACTIVE, `k.start = 'inbox'`, 'k.project_id IS NULL');
        break;
      case 'today':
        where.push(ACTIVE);
        where.push(`((k.start_date IS NOT NULL AND k.start_date <= $today) OR (k.deadline IS NOT NULL AND k.deadline <= $today))`);
        order = 'k.evening, (k.deadline IS NULL), k.deadline, k.position';
        break;
      case 'upcoming':
        where.push(ACTIVE, `(k.start_date > $today OR (k.deadline > $today AND (k.start_date IS NULL OR k.start_date <= $today) AND k.start != 'someday'))`);
        order = `CASE WHEN k.start_date > $today THEN k.start_date ELSE k.deadline END, k.position`;
        break;
      case 'anytime':
        where.push(ACTIVE, `k.start = 'anytime'`, `(k.start_date IS NULL OR k.start_date <= $today)`, PROJECT_AVAILABLE);
        order = 'COALESCE(pa.position, a.position, -1), COALESCE(p.position, -1), k.position';
        break;
      case 'someday':
        where.push(ACTIVE, `(k.start = 'someday' AND (k.start_date IS NULL OR k.start_date <= $today) OR (p.id IS NOT NULL AND p.start = 'someday'))`);
        break;
      case 'logbook':
        where.push(`k.status IN ('completed','canceled')`, 'k.trashed = 0');
        order = 'k.completed_at DESC';
        break;
      case 'trash':
        where.push('k.trashed = 1');
        order = 'k.updated_at DESC';
        break;
      case 'project': {
        const p = resolveProject(opts.project_id || opts.project);
        params.$pid = p.id;
        where.push('k.project_id = $pid', 'k.trashed = 0');
        if (!opts.include_completed) where.push(`k.status = 'open'`);
        order = `(k.status != 'open'), COALESCE(h.position, -1), k.position, k.created_at`;
        break;
      }
      case 'area': {
        const a = resolveArea(opts.area_id || opts.area);
        params.$aid = a.id;
        where.push(ACTIVE, 'k.area_id = $aid', 'k.project_id IS NULL');
        break;
      }
      case 'tag':
        where.push(ACTIVE);
        break;
      case 'all':
        where.push('k.trashed = 0');
        if (!opts.include_completed) where.push(`k.status = 'open'`);
        break;
      default:
        throw new Error(`Vue inconnue : ${view} (inbox, today, upcoming, anytime, someday, logbook, trash, project, area, tag, all)`);
    }
    if (opts.tag) {
      const tag = get('SELECT id FROM tags WHERE title = ? COLLATE NOCASE OR id = ?', opts.tag, opts.tag);
      if (!tag) return [];
      params.$tag = tag.id;
      where.push('k.id IN (SELECT item_id FROM item_tags WHERE tag_id = $tag)');
    }
    const limit = Math.min(Number(opts.limit) || (view === 'logbook' ? 300 : 2000), 5000);
    const sql = `${TASK_SELECT} WHERE ${where.map((w) => `(${w})`).join(' AND ')} ORDER BY ${order} LIMIT ${limit}`;
    const stmt = q(sql);
    stmt.setAllowUnknownNamedParameters(true);
    return decorate(stmt.all(params));
  }

  function getTask(id) {
    const row = get(`${TASK_SELECT} WHERE k.id = ?`, id);
    if (!row) throw new NotFound(`Tâche introuvable : ${id}`);
    return decorate([row])[0];
  }

  function nextPosition(table, whereSql = '1=1', ...p) {
    const r = get(`SELECT MAX(position) AS m FROM ${table} WHERE ${whereSql}`, ...p);
    return (r?.m ?? 0) + 1;
  }

  function normalizeRepeat(repeat) {
    if (repeat == null || repeat === '' || repeat === false) return null;
    let r = repeat;
    if (typeof r === 'string') {
      const s = normalize(r);
      const map = { daily: 'day', quotidien: 'day', 'chaque jour': 'day', weekly: 'week', hebdomadaire: 'week', 'chaque semaine': 'week', monthly: 'month', mensuel: 'month', 'chaque mois': 'month', yearly: 'year', annuel: 'year', 'chaque annee': 'year' };
      if (map[s]) r = { every: 1, unit: map[s] };
      else {
        try { r = JSON.parse(repeat); } catch { throw new Error(`Répétition non reconnue : ${repeat}`); }
      }
    }
    const unit = String(r.unit || '').replace(/s$/, '');
    if (!['day', 'week', 'month', 'year'].includes(unit)) throw new Error('Répétition : unit doit être day, week, month ou year');
    return JSON.stringify({ every: Math.max(1, Number(r.every) || 1), unit });
  }

  function createTask(input) {
    if (!input?.title || !String(input.title).trim()) throw new Error('Le titre est obligatoire');
    return tx(() => {
      const id = randomUUID();
      const project = input.project_id || input.project ? resolveProject(input.project_id || input.project) : null;
      const area = !project && (input.area_id || input.area) ? resolveArea(input.area_id || input.area) : null;
      const heading = project && (input.heading_id || input.heading) ? resolveHeading(input.heading_id || input.heading, project.id) : null;
      let w = parseWhen(input.when);
      if (!w) w = project || area ? { start: 'anytime', start_date: null, evening: 0 } : { start: 'inbox', start_date: null, evening: 0 };
      run(
        `INSERT INTO tasks (id, title, notes, project_id, area_id, heading_id, start, start_date, evening, deadline, reminder, priority, repeat, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        String(input.title).trim(),
        input.notes || '',
        project?.id ?? null,
        area?.id ?? null,
        heading?.id ?? null,
        w.start,
        w.start_date,
        w.evening,
        input.deadline ? resolveDay(input.deadline) : null,
        normalizeTime(input.reminder),
        clampPriority(input.priority),
        normalizeRepeat(input.repeat),
        nextPosition('tasks'),
        now(),
        now(),
      );
      if (input.ai_origin) run('UPDATE tasks SET ai_origin = ?, ai_reason = ?, ai_touched_at = ? WHERE id = ?', String(input.ai_origin), input.ai_reason || null, now(), id);
      if (input.tags) setItemTags(id, toList(input.tags));
      for (const [i, item] of toList(input.checklist).entries()) {
        run('INSERT INTO checklist_items (id, task_id, title, position) VALUES (?, ?, ?, ?)', randomUUID(), id, item, i + 1);
      }
      return getTask(id);
    });
  }

  function updateTask(id, patch = {}) {
    const task = getTask(id);
    return tx(() => {
      const sets = {};
      if (patch.title !== undefined) {
        if (!String(patch.title).trim()) throw new Error('Le titre ne peut pas être vide');
        sets.title = String(patch.title).trim();
        // Réécrite à la main : la tâche devient « la tienne ».
        if (!patch.by_ai && sets.title !== task.title) Object.assign(sets, { ai_origin: null, ai_reason: null, ai_touched_at: null });
      }
      if (patch.by_ai) {
        sets.ai_touched_at = now();
        if (patch.ai_reason) sets.ai_reason = String(patch.ai_reason);
      }
      if (patch.ai_origin !== undefined) sets.ai_origin = patch.ai_origin || null;
      if (patch.notes !== undefined) sets.notes = patch.notes || '';
      if (patch.project_id !== undefined || patch.project !== undefined) {
        const ref = patch.project_id !== undefined ? patch.project_id : patch.project;
        const p = ref ? resolveProject(ref) : null;
        sets.project_id = p?.id ?? null;
        if (p) sets.area_id = null;
        if (!p || p.id !== task.project_id) sets.heading_id = null;
        if (p && task.start === 'inbox' && patch.when === undefined) sets.start = 'anytime';
      }
      if (patch.area_id !== undefined || patch.area !== undefined) {
        const ref = patch.area_id !== undefined ? patch.area_id : patch.area;
        const a = ref ? resolveArea(ref) : null;
        sets.area_id = a?.id ?? null;
        if (a) {
          sets.project_id = null;
          sets.heading_id = null;
          if (task.start === 'inbox' && patch.when === undefined) sets.start = 'anytime';
        }
      }
      if (patch.heading_id !== undefined || patch.heading !== undefined) {
        const ref = patch.heading_id !== undefined ? patch.heading_id : patch.heading;
        const pid = sets.project_id !== undefined ? sets.project_id : task.project_id;
        sets.heading_id = ref ? resolveHeading(ref, pid).id : null;
      }
      if (patch.when !== undefined) Object.assign(sets, parseWhen(patch.when));
      if (patch.evening !== undefined) sets.evening = patch.evening ? 1 : 0;
      if (patch.deadline !== undefined) sets.deadline = patch.deadline ? resolveDay(patch.deadline) : null;
      if (patch.reminder !== undefined) sets.reminder = normalizeTime(patch.reminder);
      if (patch.priority !== undefined) sets.priority = clampPriority(patch.priority);
      if (patch.repeat !== undefined) sets.repeat = normalizeRepeat(patch.repeat);
      if (patch.position !== undefined) sets.position = Number(patch.position);
      const keys = Object.keys(sets);
      if (keys.length) {
        sets.updated_at = now();
        const cols = Object.keys(sets);
        run(`UPDATE tasks SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => sets[c]), id);
      }
      if (patch.tags !== undefined) setItemTags(id, toList(patch.tags));
      if (patch.add_tags) {
        const cur = getTask(id).tags;
        setItemTags(id, [...new Set([...cur, ...toList(patch.add_tags)])]);
      }
      return getTask(id);
    });
  }

  function nextOccurrence(dateStr, rule) {
    const { every, unit } = rule;
    if (unit === 'day') return addDays(dateStr, every);
    if (unit === 'week') return addDays(dateStr, 7 * every);
    if (unit === 'month') return addMonths(dateStr, every);
    return addMonths(dateStr, 12 * every);
  }

  function setStatus(id, status) {
    const task = getTask(id);
    return tx(() => {
      run(
        'UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?',
        status,
        status === 'open' ? null : now(),
        now(),
        id,
      );
      let next = null;
      if (status !== 'open') {
        stopTimerIf((e) => e.task_id === id);
        // Tâche répétitive : on crée la prochaine occurrence.
        if (task.status === 'open' && task.repeat) {
          const base = task.start_date || today();
          let nextDate = nextOccurrence(base, task.repeat);
          while (nextDate <= today()) nextDate = nextOccurrence(nextDate, task.repeat);
          const shift = task.deadline && task.start_date ? Math.round((new Date(task.deadline) - new Date(task.start_date)) / 86400000) : null;
          const nid = randomUUID();
          run(
            `INSERT INTO tasks (id, title, notes, project_id, area_id, heading_id, start, start_date, evening, deadline, reminder, priority, repeat, position, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'anytime', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            nid, task.title, task.notes, task.project_id, task.area_id, task.heading_id, nextDate, task.evening ? 1 : 0,
            shift != null ? addDays(nextDate, shift) : task.deadline ? nextDate : null,
            task.reminder, task.priority, JSON.stringify(task.repeat), task.position, now(), now(),
          );
          setItemTags(nid, task.tags);
          for (const c of task.checklist) {
            run('INSERT INTO checklist_items (id, task_id, title, position) VALUES (?, ?, ?, ?)', randomUUID(), nid, c.title, c.position);
          }
          next = nid;
        }
      }
      const out = getTask(id);
      if (next) out.next_occurrence = getTask(next);
      return out;
    });
  }

  const completeTask = (id) => setStatus(id, 'completed');
  const cancelTask = (id) => setStatus(id, 'canceled');
  const reopenTask = (id) => setStatus(id, 'open');

  function trashTask(id, trashed = true) {
    getTask(id);
    run('UPDATE tasks SET trashed = ?, updated_at = ? WHERE id = ?', trashed ? 1 : 0, now(), id);
    if (trashed) stopTimerIf((e) => e.task_id === id);
    return getTask(id);
  }

  function deleteTask(id) {
    run('DELETE FROM item_tags WHERE item_id = ?', id);
    run('DELETE FROM tasks WHERE id = ?', id);
    return { ok: true };
  }

  function emptyTrash() {
    return tx(() => {
      const ids = all('SELECT id FROM tasks WHERE trashed = 1').map((r) => r.id);
      const pids = all('SELECT id FROM projects WHERE trashed = 1').map((r) => r.id);
      for (const id of [...ids, ...pids]) run('DELETE FROM item_tags WHERE item_id = ?', id);
      run('DELETE FROM tasks WHERE trashed = 1');
      run('DELETE FROM projects WHERE trashed = 1');
      return { deleted_tasks: ids.length, deleted_projects: pids.length };
    });
  }

  function reorderTasks(ids) {
    tx(() => ids.forEach((id, i) => run('UPDATE tasks SET position = ? WHERE id = ?', i + 1, id)));
    return { ok: true };
  }

  // ---------- Checklist ----------
  function addChecklistItem(taskId, title) {
    getTask(taskId);
    if (!title || !String(title).trim()) throw new Error('Le titre est obligatoire');
    const id = randomUUID();
    run('INSERT INTO checklist_items (id, task_id, title, position) VALUES (?, ?, ?, ?)', id, taskId, String(title).trim(), nextPosition('checklist_items', 'task_id = ?', taskId));
    return getTask(taskId);
  }

  function updateChecklistItem(id, patch) {
    const item = get('SELECT * FROM checklist_items WHERE id = ?', id);
    if (!item) throw new NotFound('Élément de checklist introuvable');
    if (patch.title !== undefined) run('UPDATE checklist_items SET title = ? WHERE id = ?', patch.title, id);
    if (patch.done !== undefined) run('UPDATE checklist_items SET done = ? WHERE id = ?', patch.done ? 1 : 0, id);
    return getTask(item.task_id);
  }

  function deleteChecklistItem(id) {
    const item = get('SELECT * FROM checklist_items WHERE id = ?', id);
    if (!item) throw new NotFound('Élément de checklist introuvable');
    run('DELETE FROM checklist_items WHERE id = ?', id);
    return getTask(item.task_id);
  }

  // ---------- Projets ----------
  function decorateProjects(rows) {
    if (!rows.length) return rows;
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const counts = all(
      `SELECT project_id, SUM(status = 'open') AS open, SUM(status = 'completed') AS done, COUNT(*) AS total
       FROM tasks WHERE trashed = 0 AND project_id IN (${ph}) GROUP BY project_id`,
      ...ids,
    );
    const time = all(
      `SELECT project_id, SUM((julianday(COALESCE(ended_at, ?)) - julianday(started_at)) * 86400) AS secs
       FROM time_entries WHERE project_id IN (${ph}) GROUP BY project_id`,
      now(),
      ...ids,
    );
    const tagRows = all(`SELECT it.item_id, t.title FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id IN (${ph})`, ...ids);
    const c = Object.fromEntries(counts.map((r) => [r.project_id, r]));
    const s = Object.fromEntries(time.map((r) => [r.project_id, Math.round(r.secs || 0)]));
    const tags = {};
    for (const r of tagRows) (tags[r.item_id] ||= []).push(r.title);
    return rows.map((r) => {
      const k = c[r.id] || { open: 0, done: 0, total: 0 };
      return {
        ...r,
        trashed: !!r.trashed,
        open_tasks: k.open || 0,
        completed_tasks: k.done || 0,
        progress: k.total ? (k.done || 0) / k.total : 0,
        time_spent_seconds: s[r.id] || 0,
        tags: tags[r.id] || [],
      };
    });
  }

  const PROJECT_SELECT = `SELECT p.*, a.title AS area_title FROM projects p LEFT JOIN areas a ON a.id = p.area_id`;

  function listProjects(opts = {}) {
    const where = ['p.trashed = 0'];
    const params = [];
    const status = opts.status || 'open';
    if (status !== 'all') {
      where.push('p.status = ?');
      params.push(status);
    }
    if (opts.area_id || opts.area) {
      where.push('p.area_id = ?');
      params.push(resolveArea(opts.area_id || opts.area).id);
    }
    if (opts.start) {
      where.push('p.start = ?');
      params.push(opts.start);
    }
    const order = status === 'open' ? 'COALESCE(a.position, -1), p.position' : 'p.completed_at DESC';
    return decorateProjects(all(`${PROJECT_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order}`, ...params));
  }

  function getProject(ref, { withTasks = false } = {}) {
    const base = resolveProject(ref);
    const p = decorateProjects([get(`${PROJECT_SELECT} WHERE p.id = ?`, base.id)])[0];
    p.headings = all('SELECT * FROM headings WHERE project_id = ? ORDER BY position', p.id);
    if (withTasks) p.tasks = listTasks({ view: 'project', project_id: p.id, include_completed: true });
    return p;
  }

  function createProject(input) {
    if (!input?.title || !String(input.title).trim()) throw new Error('Le titre est obligatoire');
    return tx(() => {
      const id = randomUUID();
      const area = input.area_id || input.area ? resolveArea(input.area_id || input.area) : null;
      const w = parseWhen(input.when) || { start: 'anytime', start_date: null };
      run(
        `INSERT INTO projects (id, title, notes, area_id, start, start_date, deadline, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, String(input.title).trim(), input.notes || '', area?.id ?? null,
        w.start === 'inbox' ? 'anytime' : w.start, w.start_date,
        input.deadline ? resolveDay(input.deadline) : null,
        nextPosition('projects'), now(), now(),
      );
      if (input.ai_origin) run('UPDATE projects SET ai_origin = ? WHERE id = ?', String(input.ai_origin), id);
      if (input.tags) setItemTags(id, toList(input.tags));
      for (const [i, h] of toList(input.headings).entries()) {
        run('INSERT INTO headings (id, project_id, title, position) VALUES (?, ?, ?, ?)', randomUUID(), id, h, i + 1);
      }
      for (const t of toList(input.tasks)) createTaskInTx({ title: t, project_id: id, ai_origin: input.ai_origin, ai_reason: input.ai_reason });
      return getProject(id, { withTasks: true });
    });
  }

  // createTask ouvre sa propre transaction ; version sans transaction pour l'usage interne.
  function createTaskInTx(input) {
    const id = randomUUID();
    run(
      `INSERT INTO tasks (id, title, project_id, start, position, created_at, updated_at, ai_origin, ai_reason) VALUES (?, ?, ?, 'anytime', ?, ?, ?, ?, ?)`,
      id, input.title, input.project_id, nextPosition('tasks'), now(), now(), input.ai_origin || null, input.ai_reason || null,
    );
    return id;
  }

  function updateProject(ref, patch = {}) {
    const p = resolveProject(ref);
    const sets = {};
    if (patch.title !== undefined) sets.title = String(patch.title).trim();
    if (patch.notes !== undefined) sets.notes = patch.notes || '';
    if (patch.area_id !== undefined || patch.area !== undefined) {
      const r = patch.area_id !== undefined ? patch.area_id : patch.area;
      sets.area_id = r ? resolveArea(r).id : null;
    }
    if (patch.when !== undefined) {
      const w = parseWhen(patch.when);
      sets.start = w.start === 'inbox' ? 'anytime' : w.start;
      sets.start_date = w.start_date;
    }
    if (patch.deadline !== undefined) sets.deadline = patch.deadline ? resolveDay(patch.deadline) : null;
    if (patch.position !== undefined) sets.position = Number(patch.position);
    const cols = Object.keys(sets);
    if (cols.length) {
      sets.updated_at = now();
      cols.push('updated_at');
      run(`UPDATE projects SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => sets[c]), p.id);
    }
    if (patch.tags !== undefined) setItemTags(p.id, toList(patch.tags));
    return getProject(p.id);
  }

  function setProjectStatus(ref, status) {
    const p = resolveProject(ref);
    return tx(() => {
      run('UPDATE projects SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?', status, status === 'open' ? null : now(), now(), p.id);
      if (status !== 'open') {
        // Comme dans Things : terminer un projet termine (ou annule) ses tâches restantes.
        run(`UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE project_id = ? AND status = 'open'`, status, now(), now(), p.id);
        stopTimerIf((e) => e.project_id === p.id);
      }
      return getProject(p.id);
    });
  }

  function trashProject(ref, trashed = true) {
    const p = resolveProject(ref);
    run('UPDATE projects SET trashed = ?, updated_at = ? WHERE id = ?', trashed ? 1 : 0, now(), p.id);
    return getProject(p.id);
  }

  function reorderProjects(ids) {
    tx(() => ids.forEach((id, i) => run('UPDATE projects SET position = ? WHERE id = ?', i + 1, id)));
    return { ok: true };
  }

  // ---------- Sections (headings) ----------
  function addHeading(projectRef, title) {
    const p = resolveProject(projectRef);
    if (!title || !String(title).trim()) throw new Error('Le titre est obligatoire');
    const id = randomUUID();
    run('INSERT INTO headings (id, project_id, title, position) VALUES (?, ?, ?, ?)', id, p.id, String(title).trim(), nextPosition('headings', 'project_id = ?', p.id));
    return get('SELECT * FROM headings WHERE id = ?', id);
  }

  function updateHeading(id, patch) {
    if (!get('SELECT id FROM headings WHERE id = ?', id)) throw new NotFound('Section introuvable');
    if (patch.title !== undefined) run('UPDATE headings SET title = ? WHERE id = ?', patch.title, id);
    if (patch.position !== undefined) run('UPDATE headings SET position = ? WHERE id = ?', Number(patch.position), id);
    return get('SELECT * FROM headings WHERE id = ?', id);
  }

  function deleteHeading(id) {
    run('DELETE FROM headings WHERE id = ?', id);
    return { ok: true };
  }

  // ---------- Zones ----------
  function listAreas() {
    const secs = Object.fromEntries(
      all(`SELECT COALESCE(e.area_id, p.area_id, k.area_id) AS aid,
                  SUM((julianday(COALESCE(e.ended_at, ?)) - julianday(e.started_at)) * 86400) AS s
           FROM time_entries e LEFT JOIN projects p ON p.id = e.project_id LEFT JOIN tasks k ON k.id = e.task_id
           GROUP BY aid`, now()).map((r) => [r.aid, Math.round(r.s || 0)]),
    );
    return all(`
      SELECT a.*,
        (SELECT COUNT(*) FROM projects p WHERE p.area_id = a.id AND p.status = 'open' AND p.trashed = 0) AS open_projects,
        (SELECT COUNT(*) FROM tasks k WHERE k.area_id = a.id AND k.project_id IS NULL AND k.status = 'open' AND k.trashed = 0) AS open_tasks
      FROM areas a ORDER BY a.position, a.title`).map((a) => ({ ...a, time_spent_seconds: secs[a.id] || 0 }));
  }

  function createArea(input) {
    const title = typeof input === 'string' ? input : input?.title;
    if (!title || !String(title).trim()) throw new Error('Le titre est obligatoire');
    const id = randomUUID();
    const color = (typeof input === 'object' && input.color) || AREA_COLORS[all('SELECT id FROM areas').length % AREA_COLORS.length];
    run('INSERT INTO areas (id, title, position, created_at, color, notes, ai_origin) VALUES (?, ?, ?, ?, ?, ?, ?)', id, String(title).trim(), nextPosition('areas'), now(), color, (typeof input === 'object' && input.notes) || '', (typeof input === 'object' && input.ai_origin) || null);
    return get('SELECT * FROM areas WHERE id = ?', id);
  }

  function updateArea(ref, patch) {
    const a = resolveArea(ref);
    if (patch.title !== undefined) run('UPDATE areas SET title = ? WHERE id = ?', String(patch.title).trim(), a.id);
    if (patch.position !== undefined) run('UPDATE areas SET position = ? WHERE id = ?', Number(patch.position), a.id);
    if (patch.color !== undefined) run('UPDATE areas SET color = ? WHERE id = ?', patch.color || null, a.id);
    if (patch.notes !== undefined) run('UPDATE areas SET notes = ? WHERE id = ?', patch.notes || '', a.id);
    return get('SELECT * FROM areas WHERE id = ?', a.id);
  }

  function deleteArea(ref) {
    const a = resolveArea(ref);
    run('DELETE FROM areas WHERE id = ?', a.id);
    return { ok: true };
  }

  // ---------- Recherche ----------
  function search(query, { limit = 50, include_completed = true } = {}) {
    const n = normalize(query).trim();
    if (!n) return { tasks: [], projects: [], areas: [], tags: [] };
    const words = n.split(/\s+/);
    const match = (...fields) => {
      const hay = normalize(fields.filter(Boolean).join(' '));
      return words.every((w) => hay.includes(w));
    };
    const taskRows = all(`SELECT id, title, notes, status FROM tasks WHERE trashed = 0 ${include_completed ? '' : "AND status = 'open'"}`)
      .filter((r) => match(r.title, r.notes))
      .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1))
      .slice(0, limit);
    const tasks = taskRows.map((r) => getTask(r.id));
    const projects = decorateProjects(all(`${PROJECT_SELECT} WHERE p.trashed = 0`).filter((r) => match(r.title, r.notes)));
    const areas = all('SELECT * FROM areas').filter((r) => match(r.title));
    const tags = all('SELECT * FROM tags').filter((r) => match(r.title));
    return { tasks, projects, areas, tags };
  }

  // ---------- Compteurs pour la barre latérale ----------
  function counts() {
    const n = (view) => listTasks({ view }).length;
    const t = today();
    const overdue = get(
      `SELECT COUNT(*) AS c FROM tasks k LEFT JOIN projects p ON p.id = k.project_id WHERE ${ACTIVE} AND k.deadline < ?`,
      t,
    ).c;
    return { inbox: n('inbox'), today: n('today'), upcoming: n('upcoming'), anytime: n('anytime'), someday: n('someday'), overdue, trash: get('SELECT COUNT(*) AS c FROM tasks WHERE trashed = 1').c };
  }

  // ---------- Rappels ----------
  function dueReminders() {
    const t = today();
    return listTasks({ view: 'today' }).filter((k) => k.reminder && (k.start_date === t || k.deadline === t));
  }

  // ---------- Suivi du temps ----------
  // Une entrée de temps se rattache à une tâche, une mission (projects) et/ou un projet (areas).
  const ENTRY_SELECT = `
    SELECT e.*, k.title AS task_title, p.title AS project_title,
           COALESCE(e.area_id, p.area_id, k.area_id) AS area_ref, a.title AS area_title, a.color AS area_color
    FROM time_entries e
    LEFT JOIN tasks k ON k.id = e.task_id
    LEFT JOIN projects p ON p.id = e.project_id
    LEFT JOIN areas a ON a.id = COALESCE(e.area_id, p.area_id, k.area_id)`;

  function runningTimer() {
    const e = get(`${ENTRY_SELECT} WHERE e.ended_at IS NULL ORDER BY e.started_at DESC LIMIT 1`);
    if (!e) return null;
    const elapsed = Math.round((Date.now() - Date.parse(e.started_at)) / 1000);
    return {
      ...e,
      elapsed_seconds: elapsed,
      remaining_seconds: e.planned_minutes ? Math.max(0, e.planned_minutes * 60 - elapsed) : null,
    };
  }

  function stopTimerIf(pred) {
    const r = runningTimer();
    if (r && pred(r)) return stopTimer();
    return null;
  }

  function resolveTimeTarget(input) {
    let taskId = null;
    let projectId = null;
    let areaId = null;
    if (input.task_id || input.task) {
      const t = input.task_id ? getTask(input.task_id) : findTaskByTitle(input.task);
      taskId = t.id;
      projectId = t.project_id;
      areaId = t.project_id ? null : t.area_id;
    }
    if (input.project_id || input.project) {
      projectId = resolveProject(input.project_id || input.project).id;
      areaId = null;
    }
    if (input.area_id || input.area) areaId = resolveArea(input.area_id || input.area).id;
    return { taskId, projectId, areaId };
  }

  function startTimer(input = {}) {
    const { taskId, projectId, areaId } = resolveTimeTarget(input);
    const focus = Number(input.focus_minutes) || 0;
    if (!taskId && !projectId && !areaId && !focus) throw new Error('Indique une tâche, une mission ou un projet pour démarrer le minuteur');
    const stopped = runningTimer() ? stopTimer() : null;
    const id = randomUUID();
    run(
      'INSERT INTO time_entries (id, task_id, project_id, area_id, started_at, note, kind, planned_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, taskId, projectId, areaId, now(), input.note || '', focus ? 'focus' : 'work', focus || null,
    );
    return { running: runningTimer(), stopped_previous: stopped };
  }

  function stopTimer() {
    const r = runningTimer();
    if (!r) return null;
    run('UPDATE time_entries SET ended_at = ? WHERE id = ?', now(), r.id);
    const e = get('SELECT * FROM time_entries WHERE id = ?', r.id);
    return { ...r, ended_at: e.ended_at, duration_seconds: Math.round((Date.parse(e.ended_at) - Date.parse(e.started_at)) / 1000), elapsed_seconds: undefined, remaining_seconds: undefined };
  }

  function logTime(input = {}) {
    const minutes = Number(input.minutes);
    if (!(minutes > 0)) throw new Error('Indique une durée en minutes (> 0)');
    const { taskId, projectId, areaId } = resolveTimeTarget(input);
    if (!taskId && !projectId && !areaId) throw new Error('Indique une tâche, une mission ou un projet');
    const day = input.date ? resolveDay(input.date) : today();
    const end = day === today() ? new Date() : new Date(`${day}T18:00:00`);
    const start = new Date(end.getTime() - minutes * 60000);
    const id = randomUUID();
    run(
      'INSERT INTO time_entries (id, task_id, project_id, area_id, started_at, ended_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, taskId, projectId, areaId, start.toISOString(), end.toISOString(), input.note || '',
    );
    return get('SELECT * FROM time_entries WHERE id = ?', id);
  }

  function deleteTimeEntry(id) {
    run('DELETE FROM time_entries WHERE id = ?', id);
    return { ok: true };
  }

  function rangeBounds(from, to) {
    const f = from ? resolveDay(from) : addDays(today(), -6);
    const t = to ? resolveDay(to) : today();
    return { from: f, to: t, fromIso: new Date(`${f}T00:00:00`).toISOString(), toIso: new Date(`${addDays(t, 1)}T00:00:00`).toISOString() };
  }

  function timeEntries({ from, to, project, project_id, area, area_id } = {}) {
    const b = rangeBounds(from, to);
    const params = [b.fromIso, b.toIso];
    let extra = '';
    if (project || project_id) {
      extra += ' AND e.project_id = ?';
      params.push(resolveProject(project_id || project).id);
    }
    if (area || area_id) {
      extra += ' AND COALESCE(e.area_id, p.area_id, k.area_id) = ?';
      params.push(resolveArea(area_id || area).id);
    }
    const nowIso = now();
    return all(`${ENTRY_SELECT} WHERE e.started_at >= ? AND e.started_at < ? ${extra} ORDER BY e.started_at DESC`, ...params).map((e) => ({
      ...e,
      duration_seconds: Math.round((Date.parse(e.ended_at || nowIso) - Date.parse(e.started_at)) / 1000),
    }));
  }

  function timeReport(opts = {}) {
    const b = rangeBounds(opts.from, opts.to);
    const entries = timeEntries(opts);
    const byArea = {};
    const byProject = {};
    const byDay = {};
    const byTask = {};
    let total = 0;
    let focus = 0;
    let focusSessions = 0;
    for (const e of entries) {
      const s = e.duration_seconds || 0;
      total += s;
      if (e.kind === 'focus') {
        focus += s;
        focusSessions += 1;
      }
      const ak = e.area_ref || '_none';
      byArea[ak] ||= { area_id: e.area_ref, area_title: e.area_title || 'Sans projet', color: e.area_color, seconds: 0, entries: 0 };
      byArea[ak].seconds += s;
      byArea[ak].entries += 1;
      if (e.project_id) {
        byProject[e.project_id] ||= { project_id: e.project_id, project_title: e.project_title, area_title: e.area_title, seconds: 0, entries: 0 };
        byProject[e.project_id].seconds += s;
        byProject[e.project_id].entries += 1;
      }
      const day = new Date(e.started_at).toLocaleDateString('sv-SE');
      byDay[day] = (byDay[day] || 0) + s;
      if (e.task_id) {
        byTask[e.task_id] ||= { task_id: e.task_id, task_title: e.task_title, project_title: e.project_title, seconds: 0 };
        byTask[e.task_id].seconds += s;
      }
    }
    const withShare = (x) => ({ ...x, share: total ? x.seconds / total : 0, human: humanDuration(x.seconds) });
    return {
      from: b.from,
      to: b.to,
      total_seconds: total,
      total_human: humanDuration(total),
      focus_seconds: focus,
      focus_sessions: focusSessions,
      areas: Object.values(byArea).sort((a, c) => c.seconds - a.seconds).map(withShare),
      projects: Object.values(byProject).sort((a, c) => c.seconds - a.seconds).map(withShare),
      days: Object.entries(byDay).sort().map(([day, seconds]) => ({ day, seconds, human: humanDuration(seconds) })),
      top_tasks: Object.values(byTask).sort((a, c) => c.seconds - a.seconds).slice(0, 10).map((t) => ({ ...t, human: humanDuration(t.seconds) })),
      running: runningTimer(),
    };
  }

  // ---------- Réglages ----------
  function getSettings() {
    const out = structuredClone(DEFAULT_SETTINGS);
    for (const r of all('SELECT key, value FROM settings')) {
      try {
        out[r.key] = JSON.parse(r.value);
      } catch {}
    }
    return out;
  }

  function updateSettings(patch = {}) {
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in DEFAULT_SETTINGS)) throw new Error(`Réglage inconnu : ${k}`);
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
    }
    return getSettings();
  }

  // ---------- Notifications (historique) ----------
  function addNotification({ kind, title, body = '', task_id = null, dedupe = null }) {
    const r = run(
      'INSERT OR IGNORE INTO notifications (created_at, kind, title, body, task_id, dedupe) VALUES (?, ?, ?, ?, ?, ?)',
      now(), kind, title, body, task_id, dedupe,
    );
    return r.changes ? get('SELECT * FROM notifications WHERE id = ?', r.lastInsertRowid) : null;
  }

  function listNotifications({ since = 0, limit = 50 } = {}) {
    return all('SELECT * FROM notifications WHERE id > ? ORDER BY id DESC LIMIT ?', Number(since) || 0, Number(limit) || 50);
  }

  // ---------- Capteur d'activité ----------
  function recordActivity({ minute, app, idle }) {
    run(
      'INSERT INTO activity (minute, app, idle) VALUES (?, ?, ?) ON CONFLICT(minute) DO UPDATE SET app = excluded.app, idle = excluded.idle',
      minute, app || null, idle ? 1 : 0,
    );
  }

  function activityForDay(day = today()) {
    const from = new Date(`${day}T00:00:00`).toISOString();
    const to = new Date(`${addDays(day, 1)}T00:00:00`).toISOString();
    return all('SELECT * FROM activity WHERE minute >= ? AND minute < ? ORDER BY minute', from, to);
  }

  function clearActivity() {
    run('DELETE FROM activity');
    return { ok: true };
  }

  // ---------- Marquage IA ----------
  const SNAP_COLS = ['title', 'notes', 'project_id', 'area_id', 'heading_id', 'start', 'start_date', 'evening', 'deadline', 'reminder', 'priority', 'status', 'completed_at', 'trashed', 'ai_origin', 'ai_reason', 'ai_touched_at'];

  function taskSnapshot(id) {
    const row = get(`SELECT ${SNAP_COLS.join(', ')} FROM tasks WHERE id = ?`, id);
    if (!row) return null;
    return { ...row, tags: all('SELECT t.title FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = ?', id).map((r) => r.title), checklist_ids: all('SELECT id FROM checklist_items WHERE task_id = ?', id).map((r) => r.id) };
  }

  function restoreTask(id, snap) {
    if (!snap) return null;
    return tx(() => {
      const cols = SNAP_COLS.filter((c) => c in snap);
      run(`UPDATE tasks SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...cols.map((c) => snap[c]), now(), id);
      if (snap.tags) setItemTags(id, snap.tags);
      if (snap.checklist_ids) {
        const keep = new Set(snap.checklist_ids);
        for (const r of all('SELECT id FROM checklist_items WHERE task_id = ?', id)) if (!keep.has(r.id)) run('DELETE FROM checklist_items WHERE id = ?', r.id);
      }
      return getTask(id);
    });
  }

  // « Je garde » : la tâche proposée par l'IA est adoptée et perd son marquage.
  function adoptTask(id) {
    getTask(id);
    run('UPDATE tasks SET ai_origin = NULL, ai_reason = NULL, ai_touched_at = NULL, updated_at = ? WHERE id = ?', now(), id);
    return getTask(id);
  }

  function findTaskByTitle(title) {
    const n = normalize(title);
    const rows = all(`SELECT id, title FROM tasks WHERE trashed = 0 AND status = 'open'`);
    const exact = rows.filter((r) => normalize(r.title) === n);
    if (exact.length) return getTask(exact[0].id);
    const partial = rows.filter((r) => normalize(r.title).includes(n));
    if (partial.length === 1) return getTask(partial[0].id);
    if (partial.length > 1) throw new Error(`Tâche ambiguë : « ${title} » correspond à ${partial.slice(0, 5).map((r) => `« ${r.title} »`).join(', ')}…`);
    throw new NotFound(`Tâche introuvable : « ${title} »`);
  }

  function resolveTask(ref) {
    const byId = get('SELECT id FROM tasks WHERE id = ?', ref);
    return byId ? getTask(byId.id) : findTaskByTitle(ref);
  }

  return {
    db, tx, today,
    resolveProject, resolveArea, resolveHeading, resolveTask,
    listTasks, getTask, createTask, updateTask, completeTask, cancelTask, reopenTask, trashTask, deleteTask, emptyTrash, reorderTasks,
    addChecklistItem, updateChecklistItem, deleteChecklistItem,
    listProjects, getProject, createProject, updateProject, setProjectStatus, trashProject, reorderProjects,
    addHeading, updateHeading, deleteHeading,
    listAreas, createArea, updateArea, deleteArea,
    listTags, ensureTag, updateTag, deleteTag, setItemTags,
    search, counts, dueReminders,
    runningTimer, startTimer, stopTimer, logTime, deleteTimeEntry, timeEntries, timeReport,
    getSettings, updateSettings, addNotification, listNotifications,
    taskSnapshot, restoreTask, adoptTask,
    recordActivity, activityForDay, clearActivity,
  };
}

export const AREA_COLORS = ['#356b5c', '#c0663a', '#4a74b5', '#a2508f', '#b8932f', '#5d8a3a', '#7a5cc2', '#c2474f'];

export const DEFAULT_SETTINGS = {
  notifications_enabled: true,        // notifications Mac natives (et dans l'app)
  morning_briefing: '09:00',          // « tes priorités du jour » ('' = désactivé)
  priority_reminders: ['11:30', '15:30'], // rappels de priorités dans la journée
  break_after_minutes: 50,            // rappel de pause après X min de travail continu (0 = désactivé)
  focus_minutes: 25,                  // durée d'une session focus (Pomodoro)
  short_break_minutes: 5,
  long_break_minutes: 15,
  daily_report_time: '18:30',         // notification du rapport du soir ('' = désactivé)
  workdays: [1, 2, 3, 4, 5],          // jours où les rappels de priorités / pauses sont actifs (0 = dimanche)
  quiet_start: '20:00',               // pas de rappel de pause / priorités en dehors de ces heures
  quiet_end: '08:00',
  daily_focus_goal_minutes: 240,      // objectif de temps concentré par jour (pour le score)
  activity_sensor: false,             // capteur d'activité (app au premier plan + inactivité), local uniquement
  idle_threshold_minutes: 5,
  ai_enabled: true,                   // IA locale (Ollama)
  ai_url: 'http://127.0.0.1:11434',
  ai_model: 'qwen3.6:27b-q4_K_M',
  ai_morning_time: '08:00',           // briefing IA généré automatiquement à partir de cette heure (ou à l'ouverture)
  ai_keep_alive: '5m',                // durée pendant laquelle le modèle reste en mémoire après usage
  ai_num_ctx: 6144,                   // contexte réduit = moins de mémoire = plus de modèle sur la puce graphique
  ai_autopilot: true,                 // l'IA range la journée elle-même le matin (marqué en dégradé, annulable)
  user_name: '',                      // prénom utilisé par l'IA (facultatif)
  starter_projects: [],               // projets proposés au premier lancement (vide = exemples génériques)
  whisper_bin: '',                    // chemin de whisper-cli ('' = détection automatique)
  whisper_model: '',                  // chemin du modèle ggml ('' = détection automatique dans ~/.ordo/models)
};

export function humanDuration(seconds) {
  const s = Math.round(seconds || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')}`;
  if (m) return `${m} min`;
  return `${s} s`;
}

function toList(v) {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
  return String(v).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
}

function clampPriority(p) {
  if (p == null || p === '') return 0;
  const map = { aucune: 0, none: 0, basse: 1, low: 1, moyenne: 2, medium: 2, haute: 3, high: 3, urgente: 3 };
  const v = typeof p === 'string' && map[normalize(p)] !== undefined ? map[normalize(p)] : Number(p);
  return Math.max(0, Math.min(3, Math.round(v) || 0));
}

function normalizeTime(t) {
  if (t == null || t === '') return null;
  const m = String(t).trim().match(/^(\d{1,2})(?:[:h](\d{2})?)?$/i);
  if (!m) throw new Error(`Heure de rappel non reconnue : ${t} (ex. 09:30)`);
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) throw new Error(`Heure invalide : ${t}`);
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export { isIsoDate };
