// Serveur web d'Ordo : API JSON + interface (dossier public/). Aucune dépendance.
// Usage : node src/server.js   (puis ouvrir http://localhost:4747)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, defaultDbPath } from './db.js';
import { createStore, NotFound } from './store.js';
import { summarize, prioritize } from './insights.js';
import { importThings, findThingsDatabase } from './import-things.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };

export function createServer(store) {
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({ method, re, keys, handler });
  };

  // Tâches
  route('GET', '/api/counts', () => store.counts());
  route('GET', '/api/tasks', (_, qs) => store.listTasks(Object.fromEntries(qs)));
  route('POST', '/api/tasks', (_, __, body) => store.createTask(body));
  route('POST', '/api/tasks/reorder', (_, __, body) => store.reorderTasks(body.ids || []));
  route('GET', '/api/tasks/:id', (p) => store.getTask(p.id));
  route('PATCH', '/api/tasks/:id', (p, _, body) => store.updateTask(p.id, body));
  route('DELETE', '/api/tasks/:id', (p) => store.deleteTask(p.id));
  route('POST', '/api/tasks/:id/complete', (p) => store.completeTask(p.id));
  route('POST', '/api/tasks/:id/cancel', (p) => store.cancelTask(p.id));
  route('POST', '/api/tasks/:id/reopen', (p) => store.reopenTask(p.id));
  route('POST', '/api/tasks/:id/trash', (p) => store.trashTask(p.id, true));
  route('POST', '/api/tasks/:id/restore', (p) => store.trashTask(p.id, false));
  route('POST', '/api/tasks/:id/checklist', (p, _, body) => store.addChecklistItem(p.id, body.title));
  route('PATCH', '/api/checklist/:id', (p, _, body) => store.updateChecklistItem(p.id, body));
  route('DELETE', '/api/checklist/:id', (p) => store.deleteChecklistItem(p.id));
  route('POST', '/api/trash/empty', () => store.emptyTrash());
  route('GET', '/api/reminders', () => store.dueReminders());

  // Projets, sections, zones, tags
  route('GET', '/api/projects', (_, qs) => store.listProjects(Object.fromEntries(qs)));
  route('POST', '/api/projects', (_, __, body) => store.createProject(body));
  route('POST', '/api/projects/reorder', (_, __, body) => store.reorderProjects(body.ids || []));
  route('GET', '/api/projects/:id', (p) => store.getProject(p.id, { withTasks: true }));
  route('PATCH', '/api/projects/:id', (p, _, body) => store.updateProject(p.id, body));
  route('POST', '/api/projects/:id/complete', (p) => store.setProjectStatus(p.id, 'completed'));
  route('POST', '/api/projects/:id/cancel', (p) => store.setProjectStatus(p.id, 'canceled'));
  route('POST', '/api/projects/:id/reopen', (p) => store.setProjectStatus(p.id, 'open'));
  route('POST', '/api/projects/:id/trash', (p) => store.trashProject(p.id, true));
  route('POST', '/api/projects/:id/restore', (p) => store.trashProject(p.id, false));
  route('POST', '/api/projects/:id/headings', (p, _, body) => store.addHeading(p.id, body.title));
  route('PATCH', '/api/headings/:id', (p, _, body) => store.updateHeading(p.id, body));
  route('DELETE', '/api/headings/:id', (p) => store.deleteHeading(p.id));
  route('GET', '/api/areas', () => store.listAreas());
  route('POST', '/api/areas', (_, __, body) => store.createArea(body));
  route('PATCH', '/api/areas/:id', (p, _, body) => store.updateArea(p.id, body));
  route('DELETE', '/api/areas/:id', (p) => store.deleteArea(p.id));
  route('GET', '/api/tags', () => store.listTags());
  route('POST', '/api/tags', (_, __, body) => store.ensureTag(body.title));
  route('PATCH', '/api/tags/:id', (p, _, body) => store.updateTag(p.id, body));
  route('DELETE', '/api/tags/:id', (p) => store.deleteTag(p.id));
  route('GET', '/api/search', (_, qs) => store.search(qs.get('q') || ''));

  // Temps
  route('GET', '/api/timer', () => store.runningTimer());
  route('POST', '/api/timer/start', (_, __, body) => store.startTimer(body));
  route('POST', '/api/timer/stop', () => store.stopTimer());
  route('POST', '/api/time', (_, __, body) => store.logTime(body));
  route('GET', '/api/time/entries', (_, qs) => store.timeEntries(Object.fromEntries(qs)));
  route('DELETE', '/api/time/:id', (p) => store.deleteTimeEntry(p.id));
  route('GET', '/api/time/report', (_, qs) => store.timeReport(Object.fromEntries(qs)));

  // Résumé et priorités
  route('GET', '/api/summary', (_, qs) => summarize(store, { days: Number(qs.get('days')) || 7 }));
  route('GET', '/api/prioritize', (_, qs) => prioritize(store, Object.fromEntries(qs)));

  // Infos (chemins utiles pour configurer le connecteur MCP)
  route('GET', '/api/info', () => ({
    db: defaultDbPath(),
    node: process.execPath,
    mcp: path.join(path.dirname(fileURLToPath(import.meta.url)), 'mcp.js'),
    version: '1.0.0',
  }));

  // Import Things
  route('POST', '/api/import/things', (_, __, body) => {
    const file = body?.path || findThingsDatabase();
    return { file, ...importThings(store.db, file) };
  });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        // Protection simple : l'API n'accepte que les requêtes venant de l'app elle-même.
        const origin = req.headers.origin;
        if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'Origine refusée' });
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = url.pathname.match(r.re);
          if (!m) continue;
          const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
          const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readJson(req) : null;
          const out = await r.handler(params, url.searchParams, body || {});
          return send(res, 200, out ?? null);
        }
        return send(res, 404, { error: 'Route inconnue' });
      }
      return serveStatic(url.pathname, res);
    } catch (e) {
      const status = e instanceof NotFound ? 404 : 400;
      if (status === 400 && !(e instanceof Error && e.message)) console.error(e);
      return send(res, status, { error: e.message || String(e) });
    }
  });
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 5e6) reject(new Error('Requête trop grande'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(pathname, res) {
  let file = path.normalize(path.join(ROOT, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end();
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('server.js')) {
  const port = Number(process.env.PORT) || 4747;
  const host = process.env.HOST || '127.0.0.1';
  const store = createStore(openDb());
  createServer(store).listen(port, host, () => {
    console.log(`Ordo tourne sur http://localhost:${port}`);
    console.log(`Données : ${defaultDbPath()}`);
  });
}
