import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createStore } from '../src/store.js';
import { summarize, prioritize } from '../src/insights.js';
import { addDays, today } from '../src/dates.js';

const fresh = () => createStore(openDb(':memory:'));

test('Inbox, Aujourd’hui, À venir, À tout moment, Un jour', () => {
  const s = fresh();
  const t = today();
  s.createTask({ title: 'Inbox' });
  s.createTask({ title: 'Ce matin', when: 'today' });
  s.createTask({ title: 'Ce soir', when: 'ce soir' });
  s.createTask({ title: 'Plus tard', when: '+3' });
  s.createTask({ title: 'Peut-être', when: 'someday' });
  s.createTask({ title: 'Quand je veux', when: 'anytime' });
  s.createTask({ title: 'Échéance passée', when: 'anytime', deadline: addDays(t, -2) });
  const titles = (v) => s.listTasks({ view: v }).map((x) => x.title);
  assert.deepEqual(titles('inbox'), ['Inbox']);
  assert.deepEqual(titles('today'), ['Échéance passée', 'Ce matin', 'Ce soir']);
  assert.deepEqual(titles('upcoming'), ['Plus tard']);
  assert.deepEqual(titles('someday'), ['Peut-être']);
  assert.ok(titles('anytime').includes('Quand je veux'));
  assert.ok(titles('anytime').includes('Ce matin'));
  assert.ok(!titles('anytime').includes('Plus tard'));
  assert.equal(s.counts().overdue, 1);
});

test('Projets, sections, zones, tags, checklist', () => {
  const s = fresh();
  s.createArea('Travail');
  const p = s.createProject({ title: 'Site web', area: 'travail', headings: ['Design', 'Dev'], tasks: ['Maquette'] });
  assert.equal(p.area_title, 'Travail');
  assert.equal(p.headings.length, 2);
  const k = s.createTask({ title: 'Intégration', project: 'site', heading: 'Dev', tags: ['urgent', 'code'], checklist: ['HTML', 'CSS'] });
  assert.equal(k.start, 'anytime');
  assert.equal(k.heading_title, 'Dev');
  assert.deepEqual(k.tags, ['code', 'urgent']);
  assert.equal(k.checklist.length, 2);
  s.updateChecklistItem(k.checklist[0].id, { done: true });
  assert.equal(s.getTask(k.id).checklist[0].done, true);
  assert.equal(s.listTasks({ view: 'tag', tag: 'URGENT' }).length, 1);
  s.completeTask(k.id);
  const proj = s.getProject(p.id);
  assert.equal(proj.completed_tasks, 1);
  assert.equal(proj.open_tasks, 1);
  assert.equal(s.listTasks({ view: 'logbook' }).length, 1);
  s.setProjectStatus(p.id, 'completed');
  assert.equal(s.listTasks({ view: 'anytime' }).length, 0);
  assert.equal(s.search('integration').tasks.length, 1);
});

test('Répétition : terminer crée la suivante', () => {
  const s = fresh();
  const k = s.createTask({ title: 'Arroser', when: 'today', repeat: 'weekly' });
  const done = s.completeTask(k.id);
  assert.equal(done.next_occurrence.start_date, addDays(today(), 7));
  assert.equal(s.listTasks({ view: 'upcoming' }).length, 1);
});

test('Minuteur et rapport de temps par projet', () => {
  const s = fresh();
  const p = s.createProject({ title: 'Client A' });
  const k = s.createTask({ title: 'Rédiger', project: p.id });
  s.logTime({ task: 'Rédiger', minutes: 90 });
  s.logTime({ project: 'Client A', minutes: 30, date: addDays(today(), -1) });
  s.startTimer({ task_id: k.id });
  assert.ok(s.runningTimer());
  const stopped = s.stopTimer();
  assert.ok(stopped.duration_seconds >= 0);
  const r = s.timeReport();
  assert.equal(r.projects[0].project_title, 'Client A');
  assert.ok(r.total_seconds >= 120 * 60);
  assert.equal(r.days.length, 2);
});

test('Résumé et priorisation', () => {
  const s = fresh();
  s.createTask({ title: 'Banal', when: 'anytime' });
  s.createTask({ title: 'Urgent en retard', when: 'anytime', deadline: addDays(today(), -3) });
  s.createTask({ title: 'Important', when: 'today', priority: 3 });
  const top = prioritize(s);
  assert.equal(top[0].title, 'Urgent en retard');
  assert.equal(top[1].title, 'Important');
  assert.equal(top.at(-1).title, 'Banal');
  const sum = summarize(s);
  assert.match(sum.text, /En retard/);
  assert.equal(sum.counts.overdue, 1);
});
