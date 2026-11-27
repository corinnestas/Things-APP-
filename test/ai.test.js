// Tests de l'IA locale avec un faux serveur Ollama (aucun modèle nécessaire).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../src/db.js';
import { createStore } from '../src/store.js';
import { today, addDays } from '../src/dates.js';
import * as ai from '../src/ai.js';

let server;
let url;
const calls = [];

// Faux Ollama : répond selon le schéma demandé, en streaming NDJSON comme le vrai.
function answer(body) {
  const props = body.format?.properties || {};
  if (props.top3 && props.matin) {
    const refs = props.top3.items.properties.ref.enum;
    return { analyse: 'Journée chargée.', titre: 'Une journée pour Horizon', top3: [{ ref: refs[0], pourquoi: 'Le client attend' }, { ref: refs[1], pourquoi: 'Débloque la suite' }, { ref: refs.at(-1), pourquoi: 'Rapide à faire' }], matin: [refs[0]], aprem: [refs[1]], soir: [], reporter: [], conseil: 'Coupe les notifications pendant 90 minutes. T1 d’abord.' };
  }
  if (props.demain && props.bilan) {
    const refs = props.demain.items.properties.ref.enum;
    return { analyse: 'ok', titre: 'Belle journée', bilan: 'Tu as avancé.', reporter: [{ ref: refs[0], vers: 'demain' }], demain: [{ ref: refs[0], pourquoi: 'Prioritaire' }], charge: 'normale', heures: 5, conseil: 'Coupe les écrans à 22 h.' };
  }
  if (props.operations) {
    const refs = props.operations.items.properties.ref.enum || [];
    const target = body.messages.at(-1).content.match(/(T\d+) \| Appeler le notaire/)?.[1] || refs[0];
    return {
      analyse: 'Créer une tâche et reporter le notaire.',
      operations: [
        { op: 'creer', titre: 'Publier un post LinkedIn', projet: 'Agence Horizon', quand: 'demain', prio: 2 },
        { op: 'modifier', ref: target, quand: 'lundi prochain' },
      ],
      reponse: `C'est fait : post LinkedIn ajouté pour demain, et ${target} reporté à lundi.`,
    };
  }
  if (props.taches) {
    return {
      taches: [
        { titre: 'Publier un post LinkedIn', projet: 'Agence Horizon' },
        { titre: 'Voir les cartes de visite avec Alex', projet: 'Agence Horizon', echeance: 'vendredi', prio: 3 },
        { titre: 'Appeler le plombier', nouveau_projet: 'Maison du Lac' },
      ],
    };
  }
  return {};
}

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen3.6:27b-q4_K_M', size: 17e9, details: { parameter_size: '27B' } }] }));
      if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
      if (req.url === '/api/chat') {
        const body = JSON.parse(raw);
        calls.push(body);
        const text = JSON.stringify(answer(body));
        res.write(JSON.stringify({ message: { content: text.slice(0, 20) }, done: false }) + '\n');
        res.write(JSON.stringify({ message: { content: text.slice(20) }, done: false }) + '\n');
        return res.end(JSON.stringify({ message: { content: '' }, done: true, eval_count: 120, eval_duration: 40e9, prompt_eval_count: 900 }) + '\n');
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function seeded() {
  const s = createStore(openDb(':memory:'));
  s.updateSettings({ ai_url: url, ai_morning_time: '00:00' });
  s.createArea('Agence Horizon');
  s.createArea('Gestion administrative');
  s.createProject({ title: 'Lancement site', area: 'Agence Horizon' });
  s.createTask({ title: 'Envoyer le devis', project: 'Lancement site', deadline: today(), priority: 3 });
  s.createTask({ title: 'Appeler le notaire', area: 'Gestion administrative', when: 'today' });
  s.createTask({ title: 'Classer les factures', area: 'Gestion administrative' });
  return s;
}

test('Briefing du matin : sortie structurée, rendu, pilote automatique et annulation', async () => {
  const s = seeded();
  const r = await ai.generateReport(s, { kind: 'morning', wait: true });
  assert.equal(r.status, 'done', r.error || '');
  const req = calls.at(-1);
  assert.equal(req.think, false);
  assert.ok(req.format.properties.top3.items.properties.ref.enum.includes('T1'));
  assert.match(r.content, /Tes 3 priorités/);
  assert.match(r.content, /Envoyer le devis/);
  assert.doesNotMatch(r.content, /\bT1\b/); // les références ne fuitent pas dans le texte
  assert.match(r.content, /^> « /m); // citation du jour
  assert.ok(r.data.quote.author);
  // Pilote : la priorité n°3 (pas encore dans Aujourd'hui) y a été placée et marquée IA ; celles déjà dues aujourd'hui ne bougent pas.
  const moved = s.listTasks({ view: 'today' }).filter((t) => t.ai_touched_at);
  assert.ok(r.batch);
  assert.ok(r.applied.length >= 1);
  assert.ok(!r.applied.some((a) => a.title === 'Envoyer le devis'));
  assert.ok(moved.length >= 1);
  const undo = ai.undoActions(s, { batch: r.batch });
  assert.equal(undo.undone, r.applied.length);
  assert.equal(s.listTasks({ view: 'today' }).filter((t) => t.ai_touched_at).length, 0);
});

test('Briefing sans Ollama : repli calculé par Ordo', async () => {
  const s = seeded();
  s.updateSettings({ ai_url: 'http://127.0.0.1:9' });
  const r = await ai.generateReport(s, { kind: 'morning', wait: true, force: true });
  assert.equal(r.status, 'fallback');
  assert.match(r.content, /Tes 3 priorités/);
});

test('Bilan du soir : prévision de demain et conseil de repos', async () => {
  const s = seeded();
  const r = await ai.generateReport(s, { kind: 'evening', wait: true });
  assert.equal(r.status, 'done', r.error || '');
  assert.match(r.content, /Demain/);
  assert.match(r.content, /🌿/);
  assert.ok(r.suggestions.length >= 1);
  const applied = ai.applySuggestion(s, r.id, 0);
  assert.equal(applied.suggestion.applied, true);
  assert.equal(applied.task.start_date, addDays(today(), 1));
});

test('Commande en langage naturel : l’IA agit, marque et peut annuler', async () => {
  const s = seeded();
  const res = await ai.runCommand(s, 'Ajoute un post LinkedIn pour Horizon demain et repousse le notaire à lundi');
  assert.equal(res.actions.length, 2, JSON.stringify(res));
  const created = s.search('LinkedIn').tasks[0];
  assert.equal(created.ai_origin, 'commande');
  assert.equal(created.area_title, 'Agence Horizon');
  assert.equal(created.start_date, addDays(today(), 1));
  const notaire = s.search('notaire').tasks[0];
  assert.notEqual(notaire.start_date, today());
  assert.ok(notaire.ai_touched_at);
  assert.doesNotMatch(res.reponse, /\bT\d+\b/);
  ai.undoActions(s, { batch: res.batch });
  assert.equal(s.search('notaire').tasks[0].start_date, today());
  assert.equal(s.getTask(created.id).trashed, true);
});

test('Dictée : découpage instantané puis tâches structurées, nouveau projet', async () => {
  const s = seeded();
  const text = 'Dans Horizon je dois faire une publication LinkedIn et voir avec Alex les cartes de visite';
  const quick = ai.quickDictation(s, text);
  assert.equal(quick.length, 2);
  assert.equal(quick[0].area, 'Agence Horizon');
  const res = await ai.parseDictation(s, `${text} avant vendredi c'est urgent, et pour la maison du Lac appeler le plombier`);
  assert.equal(res.mode, 'ai');
  assert.equal(res.tasks.length, 3);
  assert.equal(res.tasks[1].priority, 3);
  assert.ok(res.tasks[1].deadline);
  assert.equal(res.tasks[2].new_area, 'Maison du Lac');
  const { created } = ai.createDictatedTasks(s, res.tasks);
  assert.equal(created.length, 3);
  assert.ok(created.every((t) => t.ai_origin === 'dictee'));
  assert.ok(s.listAreas().some((a) => a.title === 'Maison du Lac' && a.ai_origin === 'dictee'));
  // Réécrire le titre à la main : la tâche devient « la sienne ».
  const mine = s.updateTask(created[0].id, { title: 'Publier le post LinkedIn de lundi' });
  assert.equal(mine.ai_origin, null);
});

test('Dates parlées', () => {
  const ref = '2026-11-26'; // jeudi
  assert.equal(ai._internals.whenValue('ce soir', ref), 'evening');
  assert.equal(ai._internals.whenValue('un jour', ref), 'someday');
  assert.equal(ai._internals.whenValue('lundi prochain', ref), '2026-11-30');
  assert.equal(ai._internals.whenValue('le 3 décembre', ref), '2026-12-03');
});
