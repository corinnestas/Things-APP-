// Serveur web d'Ordo : API JSON + interface (dossier public/). Aucune dépendance.
// Usage : node src/server.js   (puis ouvrir http://localhost:4747)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, defaultDbPath } from './db.js';
import { createStore, NotFound } from './store.js';
import { summarize, prioritize, eisenhower, dailyReport } from './insights.js';
import { importThings, findThingsDatabase } from './import-things.js';
import * as ai from './ai.js';
import { createNotifier } from './notifier.js';
import { createSensor } from './sensor.js';
import { quoteOfDay } from './quotes.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };

export function createServer(store, { notifier } = {}) {
  const routes = [];
  const route = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({ method, re, keys, handler, raw: !!opts.raw });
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
  route('POST', '/api/tasks/:id/adopt', (p) => store.adoptTask(p.id));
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

  route('GET', '/api/matrix', () => eisenhower(store));
  route('GET', '/api/report', (_, qs) => dailyReport(store, { date: qs.get('date') || undefined }));
  route('GET', '/api/quote', (_, qs) => quoteOfDay(qs.get('date') || store.today(), qs.get('kind') === 'evening' ? 'evening' : 'morning'));

  // Focus (Pomodoro)
  route('POST', '/api/focus/start', (_, __, body) => store.startTimer({ ...body, focus_minutes: Number(body.minutes) || store.getSettings().focus_minutes || 25 }));

  // Réglages et notifications
  route('GET', '/api/settings', () => store.getSettings());
  route('PATCH', '/api/settings', (_, __, body) => store.updateSettings(body));
  route('GET', '/api/notifications', (_, qs) => store.listNotifications({ since: qs.get('since'), limit: qs.get('limit') }));
  route('POST', '/api/notifications/test', () => notifier?.notify({ kind: 'test', title: 'Ordo', body: 'Les notifications fonctionnent 🎉', dedupe: `test:${Date.now()}` }));
  route('POST', '/api/break', () => (notifier?.breakTaken(), { ok: true }));
  route('POST', '/api/activity/clear', () => store.clearActivity());

  // IA locale
  route('GET', '/api/ai/status', (_, qs) => ai.aiStatus(store, { fresh: qs.get('fresh') === '1' }));
  route('POST', '/api/ai/warmup', () => ai.warmUp(store));
  route('GET', '/api/ai/today', async () => {
    // Ouvrir l'app déclenche le briefing du jour s'il n'existe pas encore (après l'heure réglée).
    let morning = null;
    try {
      morning = ai.ensureMorningBriefing(store);
    } catch {}
    const day = store.today();
    return {
      morning: morning || ai.latestReport(store, { day, kind: 'morning' }),
      evening: ai.latestReport(store, { day, kind: 'evening' }),
      quote: quoteOfDay(day, new Date().getHours() >= 17 ? 'evening' : 'morning'),
    };
  });
  route('POST', '/api/ai/report', (_, __, body) => ai.generateReport(store, { kind: body.kind || 'morning', force: body.force !== false }));
  route('GET', '/api/ai/reports', (_, qs) => ai.listReports(store, { limit: qs.get('limit') }));
  route('GET', '/api/ai/reports/:id', (p) => ai.getReport(store, p.id));
  route('POST', '/api/ai/reports/:id/apply', (p, _, body) => ai.applySuggestion(store, p.id, body.index));
  route('POST', '/api/ai/command', (_, __, body) => publicJob(ai.startJob('command', (progress) => ai.runCommand(store, body.text, { onProgress: progress }))));
  route('POST', '/api/ai/optimize', (_, __, body) => publicJob(ai.startJob('optimize', (progress) => ai.optimizeTasks(store, { ...body, onProgress: progress }))));
  route('POST', '/api/ai/optimize/apply', (_, __, body) => ai.applyOptimization(store, body.action, { batch: body.batch }));
  route('GET', '/api/ai/jobs/:id', (p) => publicJob(ai.getJob(p.id)));
  route('GET', '/api/ai/actions', (_, qs) => ai.listActions(store, { limit: qs.get('limit'), batch: qs.get('batch') }));
  route('POST', '/api/ai/undo', (_, __, body) => ai.undoActions(store, body));

  // Dictée
  route('POST', '/api/voice/transcribe', (_, qs, body) => ai.transcribe(store, body, { language: qs.get('lang') || 'fr' }), { raw: true });
  route('POST', '/api/voice/parse', (_, __, body) => {
    const quick = ai.quickDictation(store, body.text, body);
    const job = ai.startJob('dictation', (progress) => ai.parseDictation(store, body.text, { ...body, onProgress: progress }));
    return { quick, job: publicJob(job) };
  });
  route('POST', '/api/voice/create', (_, __, body) => ai.createDictatedTasks(store, body.tasks, { source: body.source || 'dictee' }));

  // Infos (chemins utiles pour configurer le connecteur MCP)
  route('GET', '/api/info', () => ({
    db: defaultDbPath(),
    node: process.execPath,
    mcp: path.join(path.dirname(fileURLToPath(import.meta.url)), 'mcp.js'),
    root: path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
    platform: process.platform,
    version: '2.0.0',
  }));

  // Démarrage automatique (LaunchAgents macOS) : état et activation depuis les réglages.
  const appRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const agentFile = (label) => path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
  route('GET', '/api/system/autostart', () => ({
    supported: process.platform === 'darwin',
    ordo: fs.existsSync(agentFile('local.ordo.server')),
    ollama: fs.existsSync(agentFile('local.ordo.ollama')),
    managed: !!process.env.XPC_SERVICE_NAME?.includes('local.ordo.server'),
  }));
  route('POST', '/api/system/autostart', (_, __, body) => {
    if (process.platform !== 'darwin') throw new Error('Disponible uniquement sur Mac.');
    // Lancé à part : en s'activant, le script remplace ce serveur par la version automatique.
    const dir = process.env.ORDO_DATA_DIR || path.join(os.homedir(), '.ordo');
    fs.mkdirSync(dir, { recursive: true });
    const log = fs.openSync(path.join(dir, 'autostart.log'), 'a');
    const child = spawn(process.execPath, [path.join(appRoot, 'scripts', 'autostart.js'), body?.on === false ? 'off' : 'on'], {
      cwd: appRoot,
      detached: true,
      stdio: ['ignore', log, log],
    });
    child.unref();
    return { started: true, restarting: body?.on !== false };
  });

  // Import Things
  route('POST', '/api/import/things', (_, __, body) => {
    const file = body?.path || findThingsDatabase();
    return { file, ...importThings(store.db, file) };
  });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        // Protection simple : l'API n'accepte que les requêtes venant de l'app elle-même (et pas d'un site web).
        const origin = req.headers.origin;
        if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'Origine refusée' });
        const host = String(req.headers.host || '').replace(/:\d+$/, '');
        if (host && !['localhost', '127.0.0.1', '[::1]'].includes(host)) return send(res, 403, { error: 'Hôte refusé' });
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = url.pathname.match(r.re);
          if (!m) continue;
          const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
          const body = !['POST', 'PATCH', 'PUT'].includes(req.method) ? null : r.raw ? await readRaw(req) : await readJson(req);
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

function readRaw(req, max = 50e6) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > max) reject(new Error('Enregistrement trop long'));
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Un travail d'IA tel que l'app le voit (sans fonctions internes).
function publicJob(j) {
  return { id: j.id, kind: j.kind, status: j.status, phase: j.phase, tokens: j.tokens, started_at: j.started_at, finished_at: j.finished_at, result: j.result, error: j.error };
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
  const notifier = createNotifier(store);
  const sensor = createSensor(store);
  createServer(store, { notifier }).listen(port, host, () => {
    console.log(`Ordo tourne sur http://localhost:${port}`);
    console.log(`Données : ${defaultDbPath()}`);
    notifier.start();
    sensor.start();
  });
}
