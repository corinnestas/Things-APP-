// IA locale d'Ordo : Ollama (Qwen) pour les briefings, bilans, commandes, dictée et optimisation,
// whisper.cpp pour la transcription vocale. Tout reste sur le Mac.
//
// Ce qui rend le modèle fiable et rapide, même lent (27B sur 24 Go) :
// 1. Sorties structurées : chaque appel fournit un schéma JSON à Ollama (`format`), qui contraint
//    le décodage. Le modèle ne peut produire que du JSON valide, avec des valeurs prises dans des
//    listes fermées (références de tâches, noms de projets, actions) et des textes de longueur bornée.
// 2. Sorties minimales : le modèle ne choisit que ce qu'Ordo ne sait pas calculer (ordre, plan,
//    arbitrages, une phrase de raison). Dates, retards, chiffres et mise en forme sont ajoutés par Ordo.
// 3. Références courtes : les tâches sont présentées comme T1, T2… Moins de jetons et aucune invention.
// 4. Contexte pré-mâché et compact : scores de priorité, raisons, calendrier, capacité moyenne.
// 5. Champ « analyse » court en tête de schéma : le modèle réfléchit un peu avant de choisir,
//    sans le mode « thinking » de Qwen (bien plus long).
// 6. Budget de contexte : on estime les jetons et on coupe les listes pour tenir dans num_ctx.
// 7. Préfixe stable (consignes système identiques) : Ollama réutilise son cache, la lecture est plus rapide.
// 8. Streaming : l'app voit la progression ; repli sans IA si quelque chose échoue.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addDays, calendarLines, resolveDayLoose, weekdayName } from './dates.js';
import { prioritize, dailyReport, frDate, humanDuration } from './insights.js';
import { normalize } from './store.js';
import { dataDir } from './db.js';
import { quoteOfDay, quoteMarkdown } from './quotes.js';

// ---------------------------------------------------------------------------
// Travaux en cours (progression visible dans l'app)
// ---------------------------------------------------------------------------

const jobs = new Map();

export function startJob(kind, fn) {
  const id = randomUUID().slice(0, 8);
  const job = { id, kind, status: 'running', started_at: new Date().toISOString(), tokens: 0, preview: '', result: null, error: null };
  jobs.set(id, job);
  const progress = (p) => Object.assign(job, p);
  Promise.resolve()
    .then(() => fn(progress))
    .then((result) => Object.assign(job, { status: 'done', result, finished_at: new Date().toISOString() }))
    .catch((e) => Object.assign(job, { status: 'error', error: e.message, finished_at: new Date().toISOString() }));
  if (jobs.size > 30) jobs.delete(jobs.keys().next().value);
  return job;
}

export function getJob(id) {
  const j = jobs.get(id);
  if (!j) throw new Error('Travail introuvable (le serveur a peut-être redémarré)');
  return j;
}

// ---------------------------------------------------------------------------
// Client Ollama
// ---------------------------------------------------------------------------

let queue = Promise.resolve();
// Un seul appel au modèle à la fois : sur un Mac 24 Go, deux générations en parallèle se gênent.
function exclusive(fn) {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

function ollamaError(e) {
  if (e.name === 'AbortError') return new Error("L'IA locale a mis trop de temps à répondre");
  if (e.cause?.code === 'ECONNREFUSED' || /fetch failed/.test(e.message)) {
    return Object.assign(new Error("Ollama ne répond pas : il doit être lancé sur le Mac"), { code: 'OLLAMA_DOWN' });
  }
  return e;
}

async function http(settings, pathname, body, timeoutMs = 300000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(new URL(pathname, settings.ai_url || 'http://127.0.0.1:11434'), {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) throw Object.assign(new Error(data.error || `Ollama a répondu ${res.status}`), { status: res.status });
    return data;
  } catch (e) {
    throw ollamaError(e);
  } finally {
    clearTimeout(timer);
  }
}

// /api/chat en streaming : renvoie le message complet et appelle onToken au fil de l'eau.
async function chatStream(settings, body, { timeoutMs, onToken }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(new URL('/api/chat', settings.ai_url || 'http://127.0.0.1:11434'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, stream: true }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const t = await res.text();
      let msg = t;
      try {
        msg = JSON.parse(t).error || t;
      } catch {}
      throw Object.assign(new Error(msg || `Ollama a répondu ${res.status}`), { status: res.status });
    }
    const decoder = new TextDecoder();
    let buf = '';
    let content = '';
    let last = {};
    let tokens = 0;
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.error) throw new Error(ev.error);
        if (ev.message?.content) {
          content += ev.message.content;
          tokens += 1;
          onToken?.(tokens, content);
        }
        if (ev.done) last = ev;
      }
    }
    return { ...last, message: { content } };
  } catch (e) {
    throw ollamaError(e);
  } finally {
    clearTimeout(timer);
  }
}

// Modèle réellement utilisé : celui des réglages s'il est installé, sinon le meilleur Qwen présent.
function pickModel(settings, installed) {
  const want = settings.ai_model;
  const names = installed.map((m) => m.name);
  if (names.includes(want)) return want;
  const base = want.split(':')[0];
  const sameFamily = names.filter((n) => n.startsWith(base));
  if (sameFamily.length) return sameFamily[0];
  const qwen = installed.filter((m) => /qwen/i.test(m.name)).sort((a, b) => b.size - a.size);
  return qwen[0]?.name || names[0] || null;
}

let statusCache = { at: 0, value: null };

export async function aiStatus(store, { fresh = false } = {}) {
  const settings = store.getSettings();
  const whisper = whisperStatus(settings);
  if (!settings.ai_enabled) return { enabled: false, available: false, whisper };
  const key = `${settings.ai_url}|${settings.ai_model}`;
  // Ollama indisponible : on revérifie vite (4 s) ; disponible : toutes les 15 s.
  const ttl = statusCache.value?.available ? 15000 : 4000;
  if (!fresh && statusCache.key === key && statusCache.value && Date.now() - statusCache.at < ttl) return { ...statusCache.value, whisper, busy: busy > 0 };
  let value;
  try {
    const tags = await http(settings, '/api/tags', null, 4000);
    const installed = tags.models || [];
    const model = pickModel(settings, installed);
    let loaded = null;
    try {
      const ps = await http(settings, '/api/ps', null, 3000);
      const m = (ps.models || []).find((x) => x.name === model || x.model === model);
      if (m) loaded = { size: m.size, size_vram: m.size_vram, gpu_percent: m.size ? Math.round((100 * m.size_vram) / m.size) : null, expires_at: m.expires_at };
    } catch {}
    value = {
      enabled: true,
      available: !!model,
      url: settings.ai_url,
      configured_model: settings.ai_model,
      model,
      model_installed: installed.some((m) => m.name === settings.ai_model),
      models: installed.map((m) => ({ name: m.name, size: m.size, parameters: m.details?.parameter_size, quantization: m.details?.quantization_level })),
      loaded,
      last_speed: lastSpeed,
      hint: model ? null : `Aucun modèle installé. Dans le Terminal : ollama pull ${settings.ai_model}`,
    };
  } catch (e) {
    value = { enabled: true, available: false, url: settings.ai_url, configured_model: settings.ai_model, error: e.message, hint: e.code === 'OLLAMA_DOWN' ? 'Lance Ollama (ou le démarrage automatique d’Ordo).' : null };
  }
  statusCache = { at: Date.now(), value, key };
  return { ...value, whisper, busy: busy > 0 };
}

function stripThinking(s) {
  return String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

function parseJsonLoose(s) {
  const text = stripThinking(s).replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    return JSON.parse(text);
  } catch {}
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(text.slice(a, b + 1));
    } catch {}
  }
  return null;
}

let busy = 0;
let lastSpeed = null;

// Appel structuré : messages + schéma JSON → objet.
export async function chatJSON(store, { system, messages, schema, temperature = 0.3, numPredict = 600, numCtx, timeoutMs = 600000, onProgress }) {
  const settings = store.getSettings();
  if (!settings.ai_enabled) throw Object.assign(new Error("L'IA locale est désactivée dans les réglages"), { code: 'AI_DISABLED' });
  const status = await aiStatus(store);
  if (!status.available) throw Object.assign(new Error(status.error || status.hint || 'IA locale indisponible'), { code: 'OLLAMA_DOWN' });
  const model = status.model;
  const ctx = Number(numCtx || settings.ai_num_ctx) || 6144;

  onProgress?.({ phase: busy ? 'en attente' : 'chargement' });
  return exclusive(async () => {
    busy++;
    const started = Date.now();
    let lastErr;
    let useThink = true;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const body = {
          model,
          format: schema,
          keep_alive: settings.ai_keep_alive || '5m',
          messages: [{ role: 'system', content: system }, ...messages],
          options: {
            num_ctx: ctx,
            num_predict: numPredict,
            // Réglages recommandés pour Qwen sans réflexion, un peu plus déterministes pour l'extraction.
            temperature: attempt === 0 ? temperature : 0,
            top_p: 0.8,
            top_k: 20,
            min_p: 0,
            repeat_penalty: 1.05,
          },
        };
        if (useThink) body.think = false;
        else body.messages[body.messages.length - 1] = { ...body.messages.at(-1), content: `${body.messages.at(-1).content}\n/no_think` };
        try {
          const res = await chatStream(settings, body, {
            timeoutMs,
            onToken: (tokens, text) => onProgress?.({ phase: 'écriture', tokens, preview: text.slice(-160) }),
          });
          const data = parseJsonLoose(res.message?.content);
          if (data && typeof data === 'object') {
            statusCache.at = 0;
            const tps = res.eval_duration ? Math.round((res.eval_count / res.eval_duration) * 1e9 * 10) / 10 : null;
            if (tps) lastSpeed = tps;
            return {
              data,
              meta: { model, duration_ms: Date.now() - started, prompt_tokens: res.prompt_eval_count, output_tokens: res.eval_count, tokens_per_second: tps, load_ms: res.load_duration ? Math.round(res.load_duration / 1e6) : null, attempts: attempt + 1 },
            };
          }
          lastErr = new Error("Réponse de l'IA illisible");
        } catch (e) {
          lastErr = e;
          // Versions d'Ollama ou modèles qui ne connaissent pas le paramètre `think`.
          if (useThink && /think/i.test(e.message)) {
            useThink = false;
            continue;
          }
          if (e.code === 'OLLAMA_DOWN' || e.status === 404 || /trop de temps/.test(e.message)) throw e;
        }
      }
      throw lastErr;
    } finally {
      busy--;
    }
  });
}

// Précharge le modèle en mémoire (à l'ouverture de l'app) pour que la première demande soit plus rapide.
export async function warmUp(store) {
  const s = await aiStatus(store);
  if (!s.available || s.loaded) return { ok: !!s.available, already_loaded: !!s.loaded };
  const settings = store.getSettings();
  http(settings, '/api/generate', { model: s.model, prompt: '', keep_alive: settings.ai_keep_alive || '5m', options: { num_ctx: Number(settings.ai_num_ctx) || 6144 } }, 180000).catch(() => {});
  return { ok: true, loading: true };
}

// ---------------------------------------------------------------------------
// Construction d'un contexte compact
// ---------------------------------------------------------------------------

const approxTokens = (s) => Math.ceil(String(s).length / 3.3); // français ≈ 3,3 caractères par jeton

const PRIO = ['', 'prio basse', 'prio moyenne', 'prio HAUTE'];
const short = (d) => (d ? `${weekdayName(d).slice(0, 3)} ${d.slice(8, 10)}/${d.slice(5, 7)}` : '');

function taskLine(ref, t, today) {
  const where = [t.area_title, t.project_title].filter(Boolean).join(' › ') || (t.start === 'inbox' ? 'À classer' : 'sans projet');
  const bits = [where];
  if (t.deadline) bits.push(`${t.deadline < today ? 'EN RETARD, échéance' : 'échéance'} ${short(t.deadline)}${t.deadline === today ? " (aujourd'hui)" : ''}`);
  if (t.start_date && t.start_date <= today) bits.push(t.evening ? 'prévue ce soir' : "prévue aujourd'hui");
  else if (t.start_date) bits.push(`prévue ${short(t.start_date)}`);
  if (t.start === 'someday') bits.push('un jour');
  if (t.priority) bits.push(PRIO[t.priority]);
  if (t.tags?.length) bits.push(`#${t.tags.slice(0, 3).join(' #')}`);
  if (t.checklist?.length) bits.push(`checklist ${t.checklist.filter((c) => c.done).length}/${t.checklist.length}`);
  if (t.time_spent_seconds > 300) bits.push(`${humanDuration(t.time_spent_seconds)} passées`);
  if (t.score !== undefined) bits.push(`score ${t.score}`);
  return `${ref} | ${t.title.slice(0, 90)} | ${bits.join(' | ')}`;
}

// Associe des références courtes (T1, T2…) aux tâches retenues.
function makeRefs() {
  const byRef = new Map();
  const byId = new Map();
  return {
    add(t) {
      if (byId.has(t.id)) return byId.get(t.id);
      const r = `T${byRef.size + 1}`;
      byRef.set(r, t);
      byId.set(t.id, r);
      return r;
    },
    get: (r) => byRef.get(String(r || '').trim()),
    refOf: (id) => byId.get(id),
    list: () => [...byRef.keys()],
    size: () => byRef.size,
  };
}

function structureLines(store, { maxMissions = 8 } = {}) {
  const areas = store.listAreas();
  const missions = store.listProjects();
  const out = [];
  for (const a of areas) {
    const ms = missions.filter((m) => m.area_id === a.id);
    const list = ms.slice(0, maxMissions).map((m) => `${m.title} (${m.open_tasks ?? 0})`).join(', ');
    out.push(`- ${a.title}${a.open_tasks ? ` : ${a.open_tasks} tâche(s) directes` : ''}${ms.length ? ` ; missions : ${list}${ms.length > maxMissions ? `, +${ms.length - maxMissions}` : ''}` : ''}`);
  }
  const orphan = missions.filter((m) => !m.area_id);
  if (orphan.length) out.push(`- (missions sans projet) : ${orphan.slice(0, maxMissions).map((m) => m.title).join(', ')}`);
  return out;
}

function fitToBudget(lines, budgetTokens) {
  const out = [];
  let used = 0;
  for (const l of lines) {
    const t = approxTokens(l) + 1;
    if (used + t > budgetTokens) break;
    out.push(l);
    used += t;
  }
  return out;
}

// Contexte commun aux briefings, bilans et commandes.
function planningContext(store, { kind = 'morning', maxTasks = 40 } = {}) {
  const settings = store.getSettings();
  const day = store.today();
  const refs = makeRefs();
  const scored = prioritize(store, { limit: 60 });
  const scoreById = new Map(scored.map((s) => [s.id, s]));
  const todayTasks = store.listTasks({ view: 'today' });
  const upcoming = store.listTasks({ view: 'upcoming' });
  const inbox = store.listTasks({ view: 'inbox' });
  const tomorrow = addDays(day, 1);

  const withScore = (t) => ({ ...t, score: scoreById.get(t.id)?.score, reasons: scoreById.get(t.id)?.reasons || [] });
  const pick = new Map();
  const addAll = (list) => list.forEach((t) => pick.set(t.id, withScore(t)));
  addAll(todayTasks);
  addAll(upcoming.filter((t) => (t.deadline && t.deadline <= addDays(day, 7)) || (t.start_date && t.start_date <= addDays(day, kind === 'evening' ? 2 : 1))));
  const full = new Map(store.listTasks({ view: 'all' }).map((t) => [t.id, t]));
  for (const s of scored) if (full.has(s.id)) pick.set(s.id, withScore(full.get(s.id)));
  addAll(inbox.slice(0, 8));

  const ordered = [...pick.values()].sort((a, b) => (b.score ?? -99) - (a.score ?? -99));
  const ctxTokens = Number(settings.ai_num_ctx) || 6144;
  const budget = Math.max(700, ctxTokens - 1100 /* consignes */ - 700 /* réponse */ - 500 /* marge */);
  const kept = fitToBudget(ordered.map((t) => taskLine('T00', t, day)), budget * 0.7).length;
  const tasks = ordered.slice(0, Math.min(kept, maxTasks));
  const taskLines = tasks.map((t) => taskLine(refs.add(t), t, day));

  const r = dailyReport(store, { date: day });
  const L = [];
  const now = new Date();
  L.push(`Nous sommes ${frDate(day)}, il est ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.${settings.user_name ? ` Utilisateur : ${settings.user_name}.` : ''}`);
  L.push('', 'Calendrier :', ...calendarLines(day, 8));
  L.push('', 'Projets et missions :', ...fitToBudget(structureLines(store), budget * 0.15));
  const dur = (x) => (x > 0 ? humanDuration(x) : 'aucun temps');
  L.push('', `Capacité habituelle (7 derniers jours) : ${Math.round(r.average_7_days.completed * 10) / 10} tâches/jour, ${dur(r.average_7_days.seconds)} suivi/jour.`);
  if (kind === 'evening') {
    L.push(`Aujourd'hui : ${r.completed.length} terminée(s)${r.planned ? ` sur ${r.planned} prévue(s)` : ''}, ${dur(r.time.total_seconds)} suivi, score ${r.score}/100.`);
    if (r.completed.length) L.push(`Terminé : ${r.completed.slice(0, 12).map((t) => t.title).join(' ; ')}`);
    if (r.time.areas.length) L.push(`Temps par projet : ${r.time.areas.map((a) => `${a.area_title} ${a.human}`).join(', ')}`);
    L.push(`Déjà prévu demain (${weekdayName(tomorrow)}) : ${tasks.filter((t) => t.start_date === tomorrow || t.deadline === tomorrow).length} ; non fait aujourd'hui : ${r.remaining_today.length}.`);
  } else if (kind === 'morning') {
    const y = dailyReport(store, { date: addDays(day, -1) });
    L.push(`Hier : ${y.completed.length} terminée(s), ${dur(y.time.total_seconds)} suivi${y.time.areas.length ? ` (${y.time.areas.slice(0, 4).map((a) => `${a.area_title} ${a.human}`).join(', ')})` : ''}.`);
  }
  L.push(`Aujourd'hui déjà prévu : ${todayTasks.length} tâche(s).${inbox.length ? ` À classer : ${inbox.length}.` : ''}`);
  L.push('', 'Tâches (réf | titre | projet › mission | infos | score Ordo, plus haut = plus pressant) :');
  L.push(...taskLines);
  return { text: L.join('\n'), refs, tasks, report: r, todayIds: new Set(todayTasks.map((t) => t.id)) };
}

// ---------------------------------------------------------------------------
// Schémas JSON compacts
// ---------------------------------------------------------------------------

const S = (maxLength) => ({ type: 'string', maxLength });
const refEnum = (refs) => ({ type: 'string', enum: refs });
const refList = (refs, maxItems) => ({ type: 'array', maxItems, items: refEnum(refs) });
const why = (refs) => ({ type: 'object', properties: { ref: refEnum(refs), pourquoi: S(90) }, required: ['ref', 'pourquoi'] });

function briefingSchema(refs) {
  return {
    type: 'object',
    properties: {
      analyse: S(220),
      titre: S(70),
      top3: { type: 'array', minItems: 1, maxItems: 3, items: why(refs) },
      matin: refList(refs, 4),
      aprem: refList(refs, 4),
      soir: refList(refs, 3),
      reporter: refList(refs, 5),
      conseil: S(150),
    },
    required: ['analyse', 'titre', 'top3', 'matin', 'aprem', 'soir', 'reporter', 'conseil'],
  };
}

function eveningSchema(refs) {
  return {
    type: 'object',
    properties: {
      analyse: S(220),
      titre: S(70),
      bilan: S(240),
      reporter: { type: 'array', maxItems: 6, items: { type: 'object', properties: { ref: refEnum(refs), vers: { type: 'string', enum: ['demain', 'semaine_prochaine', 'un_jour'] } }, required: ['ref', 'vers'] } },
      demain: { type: 'array', minItems: 1, maxItems: 3, items: why(refs) },
      charge: { type: 'string', enum: ['légère', 'normale', 'chargée', 'surchargée'] },
      heures: { type: 'number' },
      conseil: S(150),
    },
    required: ['analyse', 'titre', 'bilan', 'reporter', 'demain', 'charge', 'heures', 'conseil'],
  };
}

// ---------------------------------------------------------------------------
// Consignes (préfixe stable pour profiter du cache d'Ollama)
// ---------------------------------------------------------------------------

const SYSTEM_PLANNER = `Tu es l'assistant d'organisation intégré à Ordo, un gestionnaire de tâches personnel.
Un « projet » est un grand domaine (client, activité, vie perso) ; il contient des « missions » ; chaque mission contient des tâches.
Tu aides à décider quoi faire, dans quel ordre, et quoi lâcher.

Règles :
- Français, tutoiement, ton direct et chaleureux. Très bref : chaque texte tient en une phrase courte.
- Uniquement les données fournies : n'invente ni tâche, ni date, ni chiffre.
- Les champs « ref » et les listes contiennent des références (T1, T2…). Dans les textes, cite le titre, jamais la référence.
- Les dates, retards et scores sont déjà affichés par Ordo : ne les répète pas, donne la raison de fond (enjeu, dépendance, effort, énergie).
- Une tâche EN RETARD ou due aujourd'hui passe avant le reste, sauf raison claire.
- Sois réaliste : compare la charge à la capacité habituelle. Si c'est trop, mets le surplus dans « reporter ».
- Travail exigeant le matin ; appels, mails et petites tâches en fin de journée.
- « conseil » : le matin, un conseil concret de productivité adapté à la journée (une phrase) ; le soir, un conseil de repos et de ménagement de soi (déconnecter, dormir, ne pas culpabiliser), adapté à la journée vécue.
- « analyse » : 2 phrases maximum pour réfléchir avant de choisir.`;

const SYSTEM_DICTATION = `Tu transformes une note vocale en tâches pour Ordo. Un « projet » (client, domaine) contient des « missions », qui contiennent des tâches.
Règles :
- Une tâche par action distincte (« et », « puis », « aussi », « il faut que » séparent souvent plusieurs tâches).
- titre : 3 à 10 mots, commence par un verbe à l'infinitif. Garde noms de personnes, lieux, montants.
- Corrige les erreurs évidentes de transcription, surtout les noms proches de ceux de la liste.
- projet : nom exact pris dans la liste si mentionné ou évident (« dans Martin » → le projet dont le nom contient Martin). Projet cité mais absent de la liste → « nouveau_projet ».
- mission : seulement si une mission de ce projet correspond clairement.
- quand : expression telle que dite (« demain », « vendredi », « ce soir », « le 3 décembre », « un jour »).
- echeance : seulement si une limite est dite (« avant vendredi », « pour le 15 »).
- prio : 3 si urgent / important / au plus vite, 2 si assez important.
- etapes : sous-étapes énumérées pour une même tâche. notes : détail utile qui ne tient pas dans le titre.
- Omets tout champ vide. N'invente rien. Ignore les hésitations.`;

const DICTATION_EXAMPLE_USER = `Projets (exemple) : « Boulangerie Martin » (missions : « Site web », « Salon 2026 ») ; « Maison ».
Dictée : « euh alors pour la boulangerie il faut que je mette à jour les horaires sur le site et que j'appelle Sophie pour le salon avant vendredi c'est urgent, et à la maison racheter des ampoules, du savon et du café »`;

const DICTATION_EXAMPLE_ASSISTANT = JSON.stringify({
  taches: [
    { titre: 'Mettre à jour les horaires sur le site', projet: 'Boulangerie Martin', mission: 'Site web' },
    { titre: 'Appeler Sophie pour le salon', projet: 'Boulangerie Martin', mission: 'Salon 2026', echeance: 'vendredi', prio: 3 },
    { titre: 'Racheter des courses pour la maison', projet: 'Maison', etapes: ['Ampoules', 'Savon', 'Café'] },
  ],
});

const SYSTEM_COMMAND = `Tu es l'agent d'Ordo, un gestionnaire de tâches. Tu exécutes les demandes de l'utilisateur en produisant des opérations précises sur ses tâches.
Un « projet » (client, domaine) contient des « missions », qui contiennent des tâches.

Opérations possibles (champ « op ») :
- creer : nouvelle tâche (titre obligatoire ; projet, mission, quand, echeance, prio, etapes, notes facultatifs).
- modifier : changer une tâche existante (ref obligatoire ; seulement les champs à changer).
- terminer : marquer une tâche existante comme faite (ref).
- supprimer : mettre une tâche existante à la corbeille (ref) — seulement si c'est explicitement demandé.
- creer_mission : nouvelle mission (titre ; projet facultatif ; etapes = tâches de départ).
- creer_projet : nouveau projet (titre).
Champs : quand = « aujourd'hui », « ce soir », « demain », un jour de la semaine, « un jour », « à classer », une date (« le 3 décembre »), ou « aucune » pour retirer la date. prio : 0 à 3.

Règles :
- Fais exactement ce qui est demandé, rien de plus. Une demande qui ne demande aucun changement (question) → aucune opération, réponds dans « reponse ».
- Désigne les tâches existantes par leur référence (T1…) dans « ref ». N'en invente pas.
- Titres de nouvelles tâches : verbe à l'infinitif, 3 à 10 mots.
- « reponse » : une ou deux phrases en français, tutoiement, qui disent ce que tu as fait ou répondent à la question (cite des titres, pas des références).`;

// ---------------------------------------------------------------------------
// Journal des actions de l'IA (historique + annulation)
// ---------------------------------------------------------------------------

function logAction(store, { batch, source, kind, item_id, label, before }) {
  store.db
    .prepare('INSERT INTO ai_actions (created_at, batch, source, kind, item_id, label, before) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(new Date().toISOString(), batch, source, kind, item_id || null, label, before ? JSON.stringify(before) : null);
}

export function listActions(store, { limit = 50, batch } = {}) {
  const rows = batch
    ? store.db.prepare('SELECT * FROM ai_actions WHERE batch = ? ORDER BY id').all(batch)
    : store.db.prepare('SELECT * FROM ai_actions ORDER BY id DESC LIMIT ?').all(Number(limit) || 50);
  return rows.map(({ before, ...r }) => ({ ...r, undone: !!r.undone }));
}

// Annule une action (id) ou tout un lot (batch).
export function undoActions(store, { id, batch }) {
  const rows = id
    ? store.db.prepare('SELECT * FROM ai_actions WHERE id = ? AND undone = 0').all(Number(id))
    : store.db.prepare('SELECT * FROM ai_actions WHERE batch = ? AND undone = 0 ORDER BY id DESC').all(batch);
  let undone = 0;
  for (const r of rows) {
    try {
      if (r.kind === 'create' && r.item_id) store.trashTask(r.item_id, true);
      else if (r.kind === 'create_project' && r.item_id) store.trashProject(r.item_id, true);
      else if (r.kind === 'create_area' && r.item_id) {
        const a = store.listAreas().find((x) => x.id === r.item_id);
        if (a && !a.open_projects && !a.open_tasks) store.deleteArea(r.item_id);
      } else if (r.before && r.item_id) store.restoreTask(r.item_id, JSON.parse(r.before));
      store.db.prepare('UPDATE ai_actions SET undone = 1 WHERE id = ?').run(r.id);
      undone++;
    } catch {}
  }
  return { undone };
}

// Applique un changement à une tâche au nom de l'IA, avec instantané pour l'annulation.
function aiUpdate(store, batch, source, taskId, patch, label, reason) {
  const before = store.taskSnapshot(taskId);
  const task = store.updateTask(taskId, { ...patch, by_ai: true, ai_reason: reason || label });
  logAction(store, { batch, source, kind: 'update', item_id: taskId, label, before });
  return task;
}

function aiCreate(store, batch, source, input, label) {
  const task = store.createTask({ ...input, ai_origin: source, ai_reason: input.ai_reason || label });
  logAction(store, { batch, source, kind: 'create', item_id: task.id, label: label || `Tâche créée : ${task.title}` });
  return task;
}

// ---------------------------------------------------------------------------
// Briefing du matin et bilan du soir
// ---------------------------------------------------------------------------

const MAX_RUN_MS = 15 * 60 * 1000;

export function latestReport(store, { day, kind }) {
  const row = store.db.prepare('SELECT * FROM ai_reports WHERE day = ? AND kind = ? ORDER BY id DESC LIMIT 1').get(day || store.today(), kind);
  return row ? decodeReport(row) : null;
}

export function listReports(store, { limit = 20 } = {}) {
  return store.db.prepare('SELECT * FROM ai_reports ORDER BY id DESC LIMIT ?').all(Number(limit) || 20).map(decodeReport);
}

export function getReport(store, id) {
  const row = store.db.prepare('SELECT * FROM ai_reports WHERE id = ?').get(Number(id));
  if (!row) throw new Error(`Rapport introuvable : ${id}`);
  return decodeReport(row);
}

function decodeReport(row) {
  let extra = {};
  try {
    const parsed = row.suggestions ? JSON.parse(row.suggestions) : {};
    extra = Array.isArray(parsed) ? { suggestions: parsed } : parsed;
  } catch {}
  const job = reportJobs.get(row.id);
  return { ...row, suggestions: extra.suggestions || [], data: extra.data || null, batch: extra.batch || null, applied: extra.applied || [], progress: row.status === 'running' && job ? { tokens: job.tokens, phase: job.phase } : null };
}

function saveReport(store, id, fields) {
  const sets = Object.keys(fields);
  store.db.prepare(`UPDATE ai_reports SET ${sets.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...sets.map((k) => fields[k]), id);
}

const reportJobs = new Map();

// Lance (en arrière-plan) la génération d'un rapport. Renvoie tout de suite la ligne « running ».
export function generateReport(store, { kind = 'morning', force = false, wait = false } = {}) {
  if (!['morning', 'evening'].includes(kind)) throw new Error('kind doit valoir morning ou evening');
  const day = store.today();
  const existing = latestReport(store, { day, kind });
  if (existing && existing.status === 'running' && Date.now() - Date.parse(existing.created_at) < MAX_RUN_MS && reportJobs.has(existing.id)) {
    return wait ? waitFor(store, existing.id) : existing;
  }
  if (existing && !force && ['done', 'fallback'].includes(existing.status)) return wait ? Promise.resolve(existing) : existing;
  const id = Number(store.db.prepare('INSERT INTO ai_reports (day, kind, status, created_at) VALUES (?, ?, ?, ?)').run(day, kind, 'running', new Date().toISOString()).lastInsertRowid);
  const progress = { tokens: 0, phase: 'préparation' };
  reportJobs.set(id, progress);
  const job = runReport(store, id, kind, progress)
    .catch(() => {})
    .finally(() => reportJobs.delete(id));
  if (wait) return job.then(() => getReport(store, id));
  return getReport(store, id);
}

async function waitFor(store, id) {
  for (let i = 0; i < 900; i++) {
    const r = getReport(store, id);
    if (r.status !== 'running') return r;
    await new Promise((res) => setTimeout(res, 1000));
  }
  return getReport(store, id);
}

async function runReport(store, id, kind, progress) {
  const ctx = planningContext(store, { kind });
  const day = store.today();
  if (!ctx.tasks.length) {
    const content = kind === 'morning'
      ? `# ☀️ ${capitalize(frDate(day))}\n\nRien d'urgent ni de prévu aujourd'hui. Profite-en pour trier « À classer » ou avancer une mission de fond.\n\n${quoteMarkdown(quoteOfDay(day, 'morning'))}`
      : `# 🌙 Bilan du ${frDate(day)}\n\n${ctx.report.text.split('\n').slice(2).join('\n')}\n\n${quoteMarkdown(quoteOfDay(day, 'evening'))}`;
    saveReport(store, id, { status: 'done', finished_at: new Date().toISOString(), content, suggestions: '{}', model: null });
    return;
  }
  const refs = ctx.refs.list();
  const ask = kind === 'morning'
    ? "Briefing du matin : choisis les 3 priorités, répartis les tâches d'aujourd'hui entre matin, après-midi et soir, et mets dans « reporter » ce qui ne tiendra pas."
    : 'Bilan du soir : résume la journée en une phrase honnête, dis quoi reporter parmi ce qui reste, puis prévois demain (3 priorités, charge, heures de travail).';
  try {
    const { data, meta } = await chatJSON(store, {
      system: SYSTEM_PLANNER,
      messages: [{ role: 'user', content: `${ctx.text}\n\n${ask}` }],
      schema: kind === 'morning' ? briefingSchema(refs) : eveningSchema(refs),
      temperature: 0.4,
      numPredict: 700,
      onProgress: (p) => Object.assign(progress, p),
    });
    const plan = kind === 'morning' ? morningPlan(store, data, ctx) : eveningPlan(store, data, ctx);
    const content = kind === 'morning' ? renderMorning(store, data, ctx) : renderEvening(store, data, ctx);
    let batch = null;
    let applied = [];
    // Pilote automatique : l'IA range elle-même la journée (marqué en dégradé, annulable).
    if (kind === 'morning' && store.getSettings().ai_autopilot && plan.length) {
      batch = `briefing-${id}`;
      applied = plan.map((s) => applyPlanned(store, batch, 'pilote', s)).filter(Boolean);
    }
    saveReport(store, id, {
      status: 'done',
      model: meta.model,
      finished_at: new Date().toISOString(),
      content,
      suggestions: JSON.stringify({ suggestions: batch ? [] : plan, applied, batch, data: { ...publicData(data, ctx), conseil: deRef(ctx, data.conseil), quote: quoteOfDay(day, kind), meta } }),
    });
  } catch (e) {
    const fb = fallbackReport(store, kind, ctx);
    saveReport(store, id, { status: 'fallback', finished_at: new Date().toISOString(), content: fb.content, suggestions: JSON.stringify({ suggestions: fb.suggestions }), error: e.message });
  }
}

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const ACTION_LABEL = {
  aujourdhui: "Mettre dans Aujourd'hui",
  ce_soir: 'Mettre à ce soir',
  demain: 'Reporter à demain',
  semaine_prochaine: 'Reporter à lundi prochain',
  un_jour: 'Déplacer dans Un jour',
  priorite_haute: 'Priorité haute',
};

// Changements de planning déduits du briefing (et non écrits librement par le modèle).
function morningPlan(store, d, ctx) {
  const day = store.today();
  const out = [];
  const seen = new Set();
  const push = (t, action, reason) => {
    if (!t || seen.has(t.id)) return;
    const inToday = (t.start_date && t.start_date <= day) || (t.deadline && t.deadline <= day);
    if (action === 'aujourdhui' && inToday && !t.evening) return seen.add(t.id);
    if (action === 'ce_soir' && inToday && t.evening) return seen.add(t.id);
    if (action === 'demain' && !inToday && !(t.deadline && t.deadline <= day)) return; // rien à reporter
    seen.add(t.id);
    out.push({ task_id: t.id, title: t.title, action, label: ACTION_LABEL[action], reason, applied: false });
  };
  (d.top3 || []).forEach((x, i) => push(ctx.refs.get(x.ref), 'aujourdhui', `Priorité n°${i + 1} du jour : ${deRef(ctx, x.pourquoi)}`));
  for (const r of [...(d.matin || []), ...(d.aprem || [])]) push(ctx.refs.get(r), 'aujourdhui', "Prévue dans le plan d'aujourd'hui");
  for (const r of d.soir || []) push(ctx.refs.get(r), 'ce_soir', 'Prévue pour ce soir');
  for (const r of d.reporter || []) {
    const t = ctx.refs.get(r);
    if (t && t.deadline && t.deadline <= day) continue; // on ne reporte pas une tâche due aujourd'hui ou en retard
    push(t, 'demain', 'Journée trop chargée : reportée à demain');
  }
  return out.slice(0, 12);
}

function eveningPlan(store, d, ctx) {
  const out = [];
  const seen = new Set();
  const map = { demain: 'demain', semaine_prochaine: 'semaine_prochaine', un_jour: 'un_jour' };
  for (const x of d.reporter || []) {
    const t = ctx.refs.get(x.ref);
    if (!t || seen.has(t.id) || !map[x.vers]) continue;
    seen.add(t.id);
    out.push({ task_id: t.id, title: t.title, action: map[x.vers], label: ACTION_LABEL[map[x.vers]], reason: 'Suggestion du bilan du soir', applied: false });
  }
  const tomorrow = addDays(store.today(), 1);
  (d.demain || []).forEach((x, i) => {
    const t = ctx.refs.get(x.ref);
    if (!t || seen.has(t.id) || t.start_date === tomorrow) return;
    seen.add(t.id);
    out.push({ task_id: t.id, title: t.title, action: 'demain', label: 'Planifier pour demain', reason: `Priorité n°${i + 1} de demain : ${deRef(ctx, x.pourquoi)}`, applied: false });
  });
  return out;
}

function actionPatch(action, day) {
  return {
    aujourdhui: { when: 'today', evening: false },
    ce_soir: { when: 'evening' },
    demain: { when: addDays(day, 1), evening: false },
    semaine_prochaine: { when: resolveDayLoose('lundi prochain', day), evening: false },
    un_jour: { when: 'someday' },
    priorite_haute: { priority: 3 },
  }[action];
}

function applyPlanned(store, batch, source, s) {
  try {
    aiUpdate(store, batch, source, s.task_id, actionPatch(s.action, store.today()), `${s.label} : ${s.title}`, s.reason);
    return { ...s, applied: true };
  } catch {
    return null;
  }
}

function taskLabel(t) {
  const where = t.project_title || t.area_title;
  return `**${t.title}**${where ? ` · _${where}_` : ''}`;
}

// Remplace les éventuelles références « T12 » qui auraient fuité dans un texte libre.
function deRef(ctx, text) {
  return String(text || '')
    .replace(/\bT(\d{1,3})\b/g, (m) => {
      const t = ctx.refs.get(m);
      return t ? `« ${t.title} »` : m;
    })
    .trim();
}

// Détails calculés par Ordo (échéance, retard) ajoutés à côté du texte de l'IA.
function facts(t, day) {
  const f = [];
  if (t.deadline) f.push(t.deadline < day ? `⚠️ en retard (${frDate(t.deadline)})` : t.deadline === day ? "⏰ due aujourd'hui" : `⏰ ${frDate(t.deadline)}`);
  return f.length ? ` · ${f.join(' · ')}` : '';
}

function renderMorning(store, d, ctx) {
  const day = store.today();
  const L = [`# ☀️ ${deRef(ctx, d.titre) || capitalize(frDate(day))}`];
  const top = (d.top3 || []).map((x) => [ctx.refs.get(x.ref), x.pourquoi]).filter(([t]) => t);
  if (top.length) {
    L.push('', '## Tes 3 priorités');
    top.forEach(([t, w], i) => L.push(`${i + 1}. ${taskLabel(t)}${facts(t, day)}  \n   ${deRef(ctx, w)}`));
  }
  const slots = [['Matin', d.matin], ['Après-midi', d.aprem], ['Soir', d.soir]]
    .map(([k, refs]) => [k, (refs || []).map((r) => ctx.refs.get(r)?.title).filter(Boolean)])
    .filter(([, ts]) => ts.length);
  if (slots.length) {
    L.push('', '## Plan');
    for (const [k, ts] of slots) L.push(`- **${k}** : ${ts.join(' · ')}`);
  }
  const rep = (d.reporter || []).map((r) => ctx.refs.get(r)?.title).filter(Boolean);
  if (rep.length) L.push('', `**À reporter** : ${rep.join(' · ')}`);
  const overdue = ctx.tasks.filter((t) => t.deadline && t.deadline < day).length;
  if (overdue) L.push('', `⚠️ ${overdue} tâche(s) en retard au total.`);
  if (d.conseil) L.push('', `💡 ${deRef(ctx, d.conseil)}`);
  L.push('', quoteMarkdown(quoteOfDay(day, 'morning')));
  return L.join('\n');
}

function renderEvening(store, d, ctx) {
  const day = store.today();
  const r = ctx.report;
  const L = [`# 🌙 ${deRef(ctx, d.titre) || `Bilan du ${frDate(day)}`}`, '', deRef(ctx, d.bilan), '', `_${r.completed.length} tâche(s) terminée(s) · ${r.time.total} suivies · score ${r.score}/100_`];
  const rep = (d.reporter || []).map((x) => ctx.refs.get(x.ref)?.title).filter(Boolean);
  if (rep.length) L.push('', `**À reporter** : ${rep.join(' · ')}`);
  L.push('', `## Demain, ${frDate(addDays(day, 1))}`);
  L.push(`Charge **${d.charge || 'normale'}**${d.heures ? ` · environ ${Math.round(d.heures * 2) / 2} h de travail` : ''}`);
  const top = (d.demain || []).map((x) => [ctx.refs.get(x.ref), x.pourquoi]).filter(([t]) => t);
  top.forEach(([t, w], i) => L.push(`${i + 1}. ${taskLabel(t)}${facts(t, day)}  \n   ${deRef(ctx, w)}`));
  if (d.conseil) L.push('', `🌿 ${deRef(ctx, d.conseil)}`);
  L.push('', quoteMarkdown(quoteOfDay(day, 'evening')));
  return L.join('\n');
}

function publicData(d, ctx) {
  const map = (x) => {
    const t = x && ctx.refs.get(x.ref);
    return t ? { task_id: t.id, title: t.title, pourquoi: x.pourquoi } : null;
  };
  const ids = (list) => (list || []).map((r) => ctx.refs.get(r)).filter(Boolean).map((t) => ({ task_id: t.id, title: t.title }));
  return {
    top3: (d.top3 || d.demain || []).map(map).filter(Boolean),
    plan: d.matin ? { matin: ids(d.matin), aprem: ids(d.aprem), soir: ids(d.soir) } : undefined,
    charge: d.charge,
    heures: d.heures,
  };
}

function fallbackReport(store, kind, ctx) {
  const day = store.today();
  const top = prioritize(store, { limit: 3 });
  const L = [];
  if (kind === 'morning') {
    L.push(`# ☀️ ${capitalize(frDate(day))}`, '', "_Briefing calculé par Ordo (l'IA locale n'était pas disponible)._", '', '## Tes 3 priorités');
    top.forEach((t, i) => L.push(`${i + 1}. **${t.title}**${t.project ? ` · _${t.project}_` : ''} — ${t.reasons.join(', ') || 'à avancer'}`));
    const overdue = ctx.tasks.filter((t) => t.deadline && t.deadline < day);
    if (overdue.length) L.push('', `⚠️ ${overdue.length} tâche(s) en retard : ${overdue.slice(0, 4).map((t) => t.title).join(', ')}`);
  } else {
    L.push(...ctx.report.text.split('\n'));
  }
  L.push('', quoteMarkdown(quoteOfDay(day, kind)));
  const action = kind === 'morning' ? 'aujourdhui' : 'demain';
  const suggestions = top
    .filter((t) => !(t.start_date && t.start_date <= day))
    .map((t) => ({ task_id: t.id, title: t.title, action, label: ACTION_LABEL[action], reason: t.reasons.join(', '), applied: false }));
  return { content: L.join('\n'), suggestions };
}

// Applique une suggestion (clic dans l'app, ou via MCP).
export function applySuggestion(store, reportId, index) {
  const report = getReport(store, reportId);
  const s = report.suggestions[Number(index)];
  if (!s) throw new Error('Suggestion introuvable');
  const batch = report.batch || `rapport-${report.id}`;
  aiUpdate(store, batch, 'suggestion', s.task_id, actionPatch(s.action, store.today()), `${s.label} : ${s.title}`, s.reason);
  report.suggestions[Number(index)] = { ...s, applied: true };
  saveReport(store, report.id, { suggestions: JSON.stringify({ suggestions: report.suggestions, applied: report.applied, batch, data: report.data }) });
  return { task: store.getTask(s.task_id), suggestion: report.suggestions[Number(index)] };
}

// Briefing automatique : à partir de l'heure réglée, une fois par jour.
export function ensureMorningBriefing(store) {
  const s = store.getSettings();
  if (!s.ai_enabled || !s.ai_morning_time) return null;
  const hm = new Date().toTimeString().slice(0, 5);
  if (hm < s.ai_morning_time) return null;
  const existing = latestReport(store, { day: store.today(), kind: 'morning' });
  if (existing && existing.status !== 'error') {
    if (existing.status !== 'running' || reportJobs.has(existing.id)) return existing;
  }
  return generateReport(store, { kind: 'morning', force: true });
}

// ---------------------------------------------------------------------------
// Commande en langage naturel : l'IA agit dans l'app
// ---------------------------------------------------------------------------

function commandSchema(refs, areaNames, missionNames) {
  const R = refs.length ? { type: 'string', enum: refs } : { type: 'string' };
  return {
    type: 'object',
    properties: {
      analyse: S(200),
      operations: {
        type: 'array',
        maxItems: 15,
        items: {
          type: 'object',
          properties: {
            op: { type: 'string', enum: ['creer', 'modifier', 'terminer', 'supprimer', 'creer_mission', 'creer_projet'] },
            ref: R,
            titre: S(100),
            projet: areaNames.length ? { type: 'string', enum: areaNames } : S(60),
            mission: missionNames.length && missionNames.length <= 150 ? { type: 'string', enum: missionNames } : S(80),
            quand: S(30),
            echeance: S(30),
            prio: { type: 'integer', enum: [0, 1, 2, 3] },
            etapes: { type: 'array', maxItems: 10, items: S(80) },
            notes: S(300),
          },
          required: ['op'],
        },
      },
      reponse: S(300),
    },
    required: ['analyse', 'operations', 'reponse'],
  };
}

function whenValue(q, day) {
  const n = normalize(q || '').trim();
  if (!n) return undefined;
  if (/^(aucune|sans date|pas de date)$/.test(n)) return 'anytime';
  if (/^(a classer|inbox)$/.test(n)) return 'inbox';
  if (/ce soir/.test(n)) return 'evening';
  if (/^(un jour|plus tard|un de ces jours)$/.test(n)) return 'someday';
  if (/^(a tout moment|n'importe quand|nimporte quand)$/.test(n)) return 'anytime';
  const d = resolveDayLoose(q, day);
  return d ? (d === day ? 'today' : d) : undefined;
}

export async function runCommand(store, instruction, { onProgress } = {}) {
  const text = String(instruction || '').trim();
  if (!text) throw new Error('Dis-moi ce que tu veux faire');
  const day = store.today();
  const ctx = planningContext(store, { kind: 'command', maxTasks: 45 });
  // Ajoute les tâches dont le titre ou le projet est cité dans la demande.
  const n = normalize(text);
  for (const t of store.listTasks({ view: 'all' })) {
    if (ctx.refs.size() >= 70) break;
    const words = normalize(t.title).split(/\s+/).filter((w) => w.length > 4);
    const hit = words.some((w) => n.includes(w)) || (t.area_title && n.includes(normalize(t.area_title).split(' ')[0])) || (t.project_title && n.includes(normalize(t.project_title)));
    if (hit && !ctx.refs.refOf(t.id)) {
      const r = ctx.refs.add(t);
      ctx.text += `\n${taskLine(r, t, day)}`;
    }
  }
  const areas = store.listAreas();
  const missions = store.listProjects();
  const schema = commandSchema(ctx.refs.list(), areas.map((a) => a.title), [...new Set(missions.map((m) => m.title))]);
  const { data, meta } = await chatJSON(store, {
    system: SYSTEM_COMMAND,
    messages: [{ role: 'user', content: `${ctx.text}\n\nDemande : « ${text} »` }],
    schema,
    temperature: 0.2,
    numPredict: 900,
    onProgress,
  });
  const batch = `commande-${randomUUID().slice(0, 8)}`;
  const done = [];
  const errors = [];
  for (const op of data.operations || []) {
    try {
      const r = executeOp(store, batch, op, { ctx, areas, missions, day, instruction: text });
      if (r) done.push(r);
    } catch (e) {
      errors.push(`${op.op}${op.titre ? ` « ${op.titre} »` : ''} : ${e.message}`);
    }
  }
  return { reponse: deRef(ctx, data.reponse), actions: done, errors, batch: done.length ? batch : null, meta };
}

function executeOp(store, batch, op, { ctx, areas, missions, day, instruction }) {
  const reason = `Demande : « ${instruction.slice(0, 120)} »`;
  const area = op.projet ? areas.find((a) => a.title === op.projet) || bestMatch(op.projet, areas) : null;
  const mission = op.mission ? missions.find((m) => m.title === op.mission && (!area || m.area_id === area.id)) || bestMatch(op.mission, missions) : null;
  switch (op.op) {
    case 'creer': {
      if (!op.titre) return null;
      const t = aiCreate(store, batch, 'commande', {
        title: op.titre,
        project_id: mission?.id,
        area_id: mission ? undefined : area?.id,
        when: whenValue(op.quand, day),
        deadline: op.echeance ? resolveDayLoose(op.echeance, day) || undefined : undefined,
        priority: op.prio || 0,
        checklist: op.etapes || [],
        notes: op.notes || '',
        ai_reason: reason,
      });
      return { kind: 'create', label: `Créée : ${t.title}`, task_id: t.id };
    }
    case 'modifier': {
      const t = ctx.refs.get(op.ref);
      if (!t) return null;
      const patch = {};
      if (op.titre && op.titre !== t.title) patch.title = op.titre;
      if (mission) patch.project_id = mission.id;
      else if (area) patch.area_id = area.id;
      const w = whenValue(op.quand, day);
      if (w) patch.when = w;
      if (op.echeance) patch.deadline = normalize(op.echeance) === 'aucune' ? null : resolveDayLoose(op.echeance, day);
      if (op.prio !== undefined) patch.priority = op.prio;
      if (op.notes) patch.notes = t.notes ? `${t.notes}\n${op.notes}` : op.notes;
      if (!Object.keys(patch).length && !op.etapes?.length) return null;
      const before = store.taskSnapshot(t.id);
      if (Object.keys(patch).length) store.updateTask(t.id, { ...patch, by_ai: true, ai_reason: reason });
      for (const e of op.etapes || []) store.addChecklistItem(t.id, e);
      if (op.etapes?.length) store.updateTask(t.id, { by_ai: true, ai_reason: reason });
      logAction(store, { batch, source: 'commande', kind: 'update', item_id: t.id, label: `Modifiée : ${t.title}`, before });
      return { kind: 'update', label: `Modifiée : ${t.title}`, task_id: t.id };
    }
    case 'terminer': {
      const t = ctx.refs.get(op.ref);
      if (!t) return null;
      const before = store.taskSnapshot(t.id);
      store.completeTask(t.id);
      logAction(store, { batch, source: 'commande', kind: 'complete', item_id: t.id, label: `Terminée : ${t.title}`, before });
      return { kind: 'complete', label: `Terminée : ${t.title}`, task_id: t.id };
    }
    case 'supprimer': {
      const t = ctx.refs.get(op.ref);
      if (!t) return null;
      const before = store.taskSnapshot(t.id);
      store.trashTask(t.id, true);
      logAction(store, { batch, source: 'commande', kind: 'trash', item_id: t.id, label: `Mise à la corbeille : ${t.title}`, before });
      return { kind: 'trash', label: `Mise à la corbeille : ${t.title}`, task_id: t.id };
    }
    case 'creer_mission': {
      if (!op.titre) return null;
      const p = store.createProject({ title: op.titre, area_id: area?.id, tasks: op.etapes || [], notes: op.notes || '', ai_origin: 'commande', ai_reason: reason });
      logAction(store, { batch, source: 'commande', kind: 'create_project', item_id: p.id, label: `Mission créée : ${p.title}` });
      return { kind: 'create_project', label: `Mission créée : ${p.title}${area ? ` (${area.title})` : ''}`, project_id: p.id };
    }
    case 'creer_projet': {
      if (!op.titre) return null;
      const existing = areas.find((a) => normalize(a.title) === normalize(op.titre));
      if (existing) return null;
      const a = store.createArea({ title: op.titre, ai_origin: 'commande' });
      areas.push(a);
      logAction(store, { batch, source: 'commande', kind: 'create_area', item_id: a.id, label: `Projet créé : ${a.title}` });
      return { kind: 'create_area', label: `Projet créé : ${a.title}`, area_id: a.id };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Dictée → tâches
// ---------------------------------------------------------------------------

function dictationSchema(areaNames, missionNames) {
  return {
    type: 'object',
    properties: {
      taches: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: {
          type: 'object',
          properties: {
            titre: S(100),
            projet: areaNames.length ? { type: 'string', enum: areaNames } : S(60),
            nouveau_projet: S(60),
            mission: missionNames.length && missionNames.length <= 150 ? { type: 'string', enum: missionNames } : S(80),
            quand: S(30),
            echeance: S(30),
            prio: { type: 'integer', enum: [0, 1, 2, 3] },
            etapes: { type: 'array', maxItems: 12, items: S(80) },
            notes: S(300),
          },
          required: ['titre'],
        },
      },
    },
    required: ['taches'],
  };
}

function bestMatch(name, candidates) {
  const n = normalize(name).trim();
  if (!n) return null;
  const exact = candidates.find((c) => normalize(c.title) === n);
  if (exact) return exact;
  const inc = candidates.filter((c) => normalize(c.title).includes(n) || n.includes(normalize(c.title)));
  if (inc.length === 1) return inc[0];
  const words = n.split(/\s+/).filter((w) => w.length > 3);
  const scored = candidates
    .map((c) => ({ c, s: words.filter((w) => normalize(c.title).includes(w)).length }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  return scored.length && (scored.length === 1 || scored[0].s > scored[1].s) ? scored[0].c : null;
}

// Découpage instantané, sans IA (affiché pendant que Qwen travaille, ou en secours).
export function quickDictation(store, text, opts = {}) {
  const transcript = String(text || '').trim();
  const areas = store.listAreas();
  const missions = store.listProjects();
  const day = store.today();
  return fallbackSplit(transcript)
    .map((titre) => normalizeDictated(store, { titre }, { areas, missions, day, ...opts, transcript: titre, fullTranscript: transcript }))
    .filter((t) => t.title);
}

// Transforme un texte dicté en propositions de tâches (pas encore créées : l'app les affiche pour validation).
export async function parseDictation(store, text, { default_area, default_project, onProgress } = {}) {
  const transcript = String(text || '').trim();
  if (!transcript) throw new Error('Rien à analyser');
  const day = store.today();
  const areas = store.listAreas();
  const missions = store.listProjects();
  const structure = areas.map((a) => {
    const ms = missions.filter((m) => m.area_id === a.id).map((m) => `« ${m.title} »`);
    return `« ${a.title} »${ms.length ? ` (missions : ${ms.slice(0, 15).join(', ')})` : ''}`;
  });
  const orphan = missions.filter((m) => !m.area_id).map((m) => `« ${m.title} »`);
  const user = [
    `Projets : ${structure.join(' ; ') || '(aucun pour l’instant)'}${orphan.length ? ` ; missions sans projet : ${orphan.slice(0, 15).join(', ')}` : ''}.`,
    default_area ? `Projet ouvert à l'écran (si aucun autre n'est cité) : « ${default_area} ».` : '',
    `Dictée : « ${transcript} »`,
  ].filter(Boolean).join('\n');
  try {
    const res = await chatJSON(store, {
      system: SYSTEM_DICTATION,
      messages: [
        { role: 'user', content: DICTATION_EXAMPLE_USER },
        { role: 'assistant', content: DICTATION_EXAMPLE_ASSISTANT },
        { role: 'user', content: user },
      ],
      schema: dictationSchema(areas.map((a) => a.title), [...new Set(missions.map((m) => m.title))]),
      temperature: 0.2,
      numPredict: 600,
      numCtx: 4096,
      onProgress,
    });
    const tasks = (res.data.taches || []).map((t) => normalizeDictated(store, t, { areas, missions, day, default_area, default_project })).filter((t) => t.title);
    return { transcript, mode: 'ai', tasks, meta: res.meta };
  } catch (e) {
    return { transcript, mode: 'simple', error: e.message, tasks: quickDictation(store, transcript, { default_area, default_project }) };
  }
}

function normalizeDictated(store, t, { areas, missions, day, default_area, default_project, transcript, fullTranscript }) {
  let area = t.projet ? areas.find((a) => a.title === t.projet) || bestMatch(t.projet, areas) : null;
  let newArea = !area && t.nouveau_projet ? String(t.nouveau_projet).trim() : '';
  if (!area && newArea) {
    const m = bestMatch(newArea, areas);
    if (m) {
      area = m;
      newArea = '';
    }
  }
  let title = String(t.titre || '').trim();
  if (!area && !newArea && transcript) {
    // Mode simple : « dans X » / « pour X » dans la phrase ou dans la dictée entière.
    const src = normalize(transcript);
    area = areas.find((a) => src.includes(normalize(a.title))) || areas.find((a) => normalize(a.title).split(/\s+/).some((w) => w.length > 4 && src.includes(w))) || null;
    if (!area && fullTranscript && fullTranscript !== transcript) {
      const whole = normalize(fullTranscript);
      const cands = areas.filter((a) => normalize(a.title).split(/\s+/).some((w) => w.length > 4 && whole.includes(w)));
      if (cands.length === 1) area = cands[0];
    }
    if (area) {
      title = title
        .replace(new RegExp(`^(?:dans|pour|chez)\\s+(?:la |le |les )?${escapeRe(area.title.split(' ')[0])}\\S*\\s*,?\\s*`, 'i'), '')
        .replace(/^(?:je dois|j'dois|dois|il faut que je|faut que je|il faut|je vais)\s+/i, '');
    }
  }
  if (!area && !newArea && default_area) area = areas.find((a) => a.title === default_area || a.id === default_area) || null;
  let mission = null;
  if (t.mission) {
    const pool = area ? missions.filter((m) => m.area_id === area.id) : missions;
    mission = pool.find((m) => m.title === t.mission) || bestMatch(t.mission, pool) || null;
    if (mission && !area) area = areas.find((a) => a.id === mission.area_id) || null;
  }
  if (!mission && default_project && !t.projet) mission = missions.find((m) => m.id === default_project || m.title === default_project) || null;

  const when = whenValue(t.quand, day) || null;
  const deadline = t.echeance ? resolveDayLoose(t.echeance, day) : null;
  title = title.replace(/\.$/, '');
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    area: area?.title || null,
    area_id: area?.id || null,
    new_area: newArea || null,
    project: mission?.title || null,
    project_id: mission?.id || null,
    when: when === 'anytime' ? null : when,
    deadline: deadline || null,
    priority: Math.max(0, Math.min(3, Number(t.prio) || 0)),
    checklist: (t.etapes || []).map((s) => String(s).trim()).filter(Boolean),
    notes: String(t.notes || '').trim(),
  };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const VERBS = 'je|j\'|il faut|faire|voir|appeler|envoyer|écrire|ecrire|préparer|preparer|acheter|racheter|réserver|reserver|payer|relancer|contacter|prendre|mettre|finir|terminer|publier|poster|rappeler|vérifier|verifier|organiser|planifier|commander|répondre|repondre|demander|signer|imprimer';

// Découpage sans IA : phrases et « et » / « puis » / « aussi ».
export function fallbackSplit(text) {
  return String(text)
    .replace(/\b(euh+|bon|alors|du coup|en fait)\b[, ]*/gi, '')
    .split(new RegExp(`\\n|[.;!?]+|,\\s*(?:et\\s+)?(?:puis\\s+)?|\\s+(?:et puis|et aussi|puis|ensuite)\\s+|\\s+et\\s+(?=(?:${VERBS})\\b)`, 'i'))
    .map((s) => s.trim().replace(/^(?:et\s+)?(?:je dois|il faut que je|il faut|faut que je|je vais|penser à|penser a|ne pas oublier de|n'oublie pas de)\s+/i, ''))
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

// Crée les tâches validées (avec création éventuelle d'un nouveau projet). Marquées « dictée ».
export function createDictatedTasks(store, tasks, { source = 'dictee' } = {}) {
  const batch = `${source}-${randomUUID().slice(0, 8)}`;
  const created = [];
  for (const t of tasks || []) {
    if (!t?.title?.trim()) continue;
    let areaId = t.area_id || null;
    if (!areaId && t.new_area) {
      const existing = store.listAreas().find((a) => normalize(a.title) === normalize(t.new_area));
      if (existing) areaId = existing.id;
      else {
        const a = store.createArea({ title: t.new_area, ai_origin: source });
        logAction(store, { batch, source, kind: 'create_area', item_id: a.id, label: `Projet créé : ${a.title}` });
        areaId = a.id;
      }
    } else if (!areaId && t.area) {
      areaId = store.listAreas().find((a) => a.title === t.area)?.id || null;
    }
    created.push(
      aiCreate(store, batch, source, {
        title: t.title,
        notes: t.notes || '',
        project_id: t.project_id || undefined,
        area_id: t.project_id ? undefined : areaId || undefined,
        when: t.when || undefined,
        deadline: t.deadline || undefined,
        priority: t.priority || 0,
        checklist: t.checklist || [],
        tags: t.tags || undefined,
        ai_reason: t.ai_reason || 'Créée depuis une dictée',
      }),
    );
  }
  return { created, batch };
}

// ---------------------------------------------------------------------------
// Agent d'optimisation : relit un lot de tâches et propose des améliorations concrètes.
// ---------------------------------------------------------------------------

const OPT_TYPES = ['renommer', 'classer', 'decouper', 'aujourdhui', 'demain', 'un_jour', 'priorite_haute', 'doublon'];

const SYSTEM_OPTIMIZER = `Tu es l'agent d'optimisation de tâches d'Ordo. Tu relis une liste de tâches et proposes des améliorations concrètes.
Un « projet » (client, domaine) contient des « missions », qui contiennent des tâches.
Types :
- renommer : titre vague → titre actionnable avec un verbe (« Devis » → « Envoyer le devis à M. Durand »). valeur = nouveau titre.
- classer : tâche sans projet ou mal rangée → valeur = « Projet » ou « Projet › Mission » exactement comme dans la liste.
- decouper : tâche trop grosse → etapes = 2 à 6 sous-étapes concrètes.
- aujourdhui / demain / un_jour : replanifier pour une raison claire.
- priorite_haute : tâche importante non marquée.
- doublon : répète une autre tâche ; valeur = référence de l'autre (ex. T4).
Règles : français, concis ; au plus 10 propositions vraiment utiles ; n'invente rien ; rien pour une tâche déjà claire et bien rangée. Omets les champs vides.`;

function optimizeSchema(refs) {
  return {
    type: 'object',
    properties: {
      analyse: S(200),
      actions: {
        type: 'array',
        maxItems: 10,
        items: {
          type: 'object',
          properties: { ref: { type: 'string', enum: refs }, type: { type: 'string', enum: OPT_TYPES }, valeur: S(100), etapes: { type: 'array', maxItems: 6, items: S(80) }, raison: S(100) },
          required: ['ref', 'type', 'raison'],
        },
      },
    },
    required: ['analyse', 'actions'],
  };
}

export async function optimizeTasks(store, { scope = 'inbox', area, project, limit = 30, onProgress } = {}) {
  let tasks;
  if (project) tasks = store.listTasks({ view: 'project', project });
  else if (area) tasks = store.listTasks({ view: 'area', area });
  else if (scope === 'today') tasks = store.listTasks({ view: 'today' });
  else if (scope === 'anytime') tasks = store.listTasks({ view: 'anytime' });
  else tasks = store.listTasks({ view: 'inbox' });
  tasks = tasks.slice(0, Math.min(Number(limit) || 30, 40));
  if (!tasks.length) return { actions: [], analyse: 'Aucune tâche à optimiser ici.', mode: 'none' };
  const day = store.today();
  const refs = makeRefs();
  const lines = tasks.map((t) => `${taskLine(refs.add(t), t, day)}${t.notes ? ` | notes : ${t.notes.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`);
  const areas = store.listAreas();
  const missions = store.listProjects();
  const places = [...areas.map((a) => a.title), ...missions.map((m) => (m.area_title ? `${m.area_title} › ${m.title}` : m.title))];
  const user = [`Projets et missions : ${places.slice(0, 120).join(' ; ') || '(aucun)'}`, `Aujourd'hui : ${weekdayName(day)} ${day}.`, '', 'Tâches :', ...lines, '', 'Propose les améliorations utiles.'].join('\n');
  const { data, meta } = await chatJSON(store, { system: SYSTEM_OPTIMIZER, messages: [{ role: 'user', content: user }], schema: optimizeSchema(refs.list()), temperature: 0.3, numPredict: 800, onProgress });
  const ctx = { refs };
  const actions = [];
  for (const a of data.actions || []) {
    const t = refs.get(a.ref);
    if (!t || !OPT_TYPES.includes(a.type)) continue;
    const item = { task_id: t.id, title: t.title, type: a.type, reason: deRef(ctx, a.raison) };
    if (a.type === 'renommer') {
      if (!a.valeur?.trim() || a.valeur.trim() === t.title) continue;
      item.value = a.valeur.trim();
      item.label = `Renommer en « ${item.value} »`;
    } else if (a.type === 'classer') {
      const [ap, mp] = String(a.valeur || '').split('›').map((s) => s.trim());
      const ar = ap ? bestMatch(ap, areas) : null;
      const mi = mp ? bestMatch(mp, missions.filter((m) => !ar || m.area_id === ar.id)) : ar ? null : bestMatch(ap || '', missions);
      if (!ar && !mi) continue;
      item.area_id = mi ? null : ar.id;
      item.project_id = mi?.id || null;
      item.value = mi ? `${mi.area_title ? `${mi.area_title} › ` : ''}${mi.title}` : ar.title;
      item.label = `Classer dans ${item.value}`;
    } else if (a.type === 'decouper') {
      const steps = (a.etapes || []).map((s) => String(s).trim()).filter(Boolean);
      if (steps.length < 2) continue;
      item.steps = steps;
      item.label = `Découper en ${steps.length} étapes`;
    } else if (a.type === 'doublon') {
      const other = refs.get(String(a.valeur || '').trim());
      if (!other || other.id === t.id) continue;
      item.duplicate_of = { task_id: other.id, title: other.title };
      item.label = `Doublon de « ${other.title} » : à la corbeille`;
    } else {
      item.label = { aujourdhui: "Mettre dans Aujourd'hui", demain: 'Reporter à demain', un_jour: 'Déplacer dans Un jour', priorite_haute: 'Priorité haute' }[a.type];
    }
    actions.push(item);
  }
  return { analyse: deRef(ctx, data.analyse), actions, meta, mode: 'ai' };
}

export function applyOptimization(store, action, { batch = `agent-${randomUUID().slice(0, 8)}` } = {}) {
  const day = store.today();
  const reason = action.reason || action.label;
  const upd = (patch) => aiUpdate(store, batch, 'agent', action.task_id, patch, `${action.label} : ${action.title}`, reason);
  switch (action?.type) {
    case 'renommer':
      return upd({ title: action.value });
    case 'classer':
      return upd(action.project_id ? { project_id: action.project_id } : { area_id: action.area_id });
    case 'decouper': {
      const before = store.taskSnapshot(action.task_id);
      for (const s of action.steps || []) store.addChecklistItem(action.task_id, s);
      store.updateTask(action.task_id, { by_ai: true, ai_reason: reason });
      logAction(store, { batch, source: 'agent', kind: 'update', item_id: action.task_id, label: `${action.label} : ${action.title}`, before });
      return store.getTask(action.task_id);
    }
    case 'aujourdhui':
      return upd({ when: 'today' });
    case 'demain':
      return upd({ when: addDays(day, 1) });
    case 'un_jour':
      return upd({ when: 'someday' });
    case 'priorite_haute':
      return upd({ priority: 3 });
    case 'doublon': {
      const before = store.taskSnapshot(action.task_id);
      store.trashTask(action.task_id, true);
      logAction(store, { batch, source: 'agent', kind: 'trash', item_id: action.task_id, label: `${action.label}`, before });
      return { ok: true };
    }
    default:
      throw new Error('Action inconnue');
  }
}

// ---------------------------------------------------------------------------
// Transcription vocale (whisper.cpp)
// ---------------------------------------------------------------------------

function firstExisting(list) {
  return list.find((p) => p && fs.existsSync(p)) || null;
}

function modelsDir() {
  return path.join(dataDir(), 'models');
}

export function whisperStatus(settings) {
  const bin = settings.whisper_bin && fs.existsSync(settings.whisper_bin)
    ? settings.whisper_bin
    : firstExisting([
        path.join(dataDir(), 'runtime/whisper/whisper-cli'),
        '/opt/homebrew/bin/whisper-cli',
        '/usr/local/bin/whisper-cli',
        '/opt/homebrew/bin/whisper-cpp',
        '/usr/local/bin/whisper-cpp',
        path.join(os.homedir(), '.local/bin/whisper-cli'),
      ]);
  let model = settings.whisper_model && fs.existsSync(settings.whisper_model) ? settings.whisper_model : null;
  if (!model) {
    const prefer = ['large-v3-turbo-q5_0', 'large-v3-turbo-q8_0', 'large-v3-turbo', 'medium', 'small', 'base'];
    const rank = (p) => {
      const i = prefer.findIndex((x) => path.basename(p).includes(x));
      return i < 0 ? 99 : i;
    };
    const found = [];
    for (const d of [modelsDir(), '/opt/homebrew/share/whisper-cpp/models', path.join(os.homedir(), '.cache/whisper')]) {
      try {
        for (const f of fs.readdirSync(d)) if (/^ggml-.*\.bin$/.test(f)) found.push(path.join(d, f));
      } catch {}
    }
    found.sort((a, b) => rank(a) - rank(b));
    model = found[0] || null;
  }
  return {
    available: !!(bin && model),
    bin,
    model,
    hint: !bin ? 'Transcription non installée (whisper.cpp)' : !model ? `Modèle de transcription manquant dans ${modelsDir()}` : null,
  };
}

// Vocabulaire donné à Whisper : il reconnaît mieux les noms de projets, missions et tags.
function whisperPrompt(store) {
  const words = [...store.listAreas().map((a) => a.title), ...store.listProjects().slice(0, 30).map((p) => p.title), ...store.listTags().slice(0, 20).map((t) => t.title)];
  const s = [...new Set(words)].join(', ');
  return s ? `Tâches à faire. Projets : ${s}.`.slice(0, 600) : 'Liste de tâches à faire.';
}

export async function transcribe(store, audio, { language = 'fr' } = {}) {
  const w = whisperStatus(store.getSettings());
  if (!w.available) throw Object.assign(new Error(w.hint || 'Transcription indisponible'), { code: 'WHISPER_MISSING' });
  if (!audio?.length) throw new Error('Enregistrement vide');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ordo-voice-'));
  const file = path.join(tmp, 'dictee.wav');
  fs.writeFileSync(file, audio);
  const threads = Math.max(2, Math.min(8, os.cpus().length - 2));
  const args = ['-m', w.model, '-f', file, '-l', language, '-nt', '-np', '-t', String(threads), '--prompt', whisperPrompt(store)];
  const started = Date.now();
  try {
    const text = await new Promise((resolve, reject) => {
      const p = spawn(w.bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      const timer = setTimeout(() => p.kill('SIGKILL'), 180000);
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('error', reject);
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(out);
        else reject(new Error(`La transcription a échoué (${code}) : ${err.split('\n').filter((l) => l && !/failed to enumerate/.test(l)).slice(-2).join(' ')}`));
      });
    });
    const clean = text
      .split('\n')
      .map((l) => l.replace(/^\s*\[[^\]]*\]\s*/, '').trim())
      .filter((l) => l && !/^\[?(musique|music|silence|blank_audio|sous-titres.*)\]?$/i.test(l))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { text: clean, duration_ms: Date.now() - started, model: path.basename(w.model) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export const _internals = { planningContext, briefingSchema, eveningSchema, dictationSchema, commandSchema, normalizeDictated, morningPlan, parseJsonLoose, taskLine, executeOp, renderMorning, renderEvening, whenValue };
