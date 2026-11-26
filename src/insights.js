// Résumés et priorisation des tâches.
import { addDays, daysBetween } from './dates.js';
import { humanDuration, normalize } from './store.js';

const URGENT_TAGS = ['urgent', 'important', 'prioritaire', 'priorite', 'priority', 'high', 'haute', '!', '!!', '!!!', 'asap'];
const PRIORITY_LABEL = ['aucune', 'basse', 'moyenne', 'haute'];

// Score de priorité (plus c'est haut, plus c'est à faire en premier) + raisons lisibles.
export function scoreTask(task, today) {
  let score = 0;
  const reasons = [];
  if (task.priority) {
    score += task.priority * 20;
    reasons.push(`priorité ${PRIORITY_LABEL[task.priority]}`);
  }
  if (task.deadline) {
    const d = daysBetween(today, task.deadline);
    if (d < 0) {
      score += 75 + Math.min(-d * 2, 30);
      reasons.push(`en retard de ${-d} jour${-d > 1 ? 's' : ''}`);
    } else if (d === 0) {
      score += 50;
      reasons.push("échéance aujourd'hui");
    } else if (d <= 2) {
      score += 38;
      reasons.push(`échéance dans ${d} jour${d > 1 ? 's' : ''}`);
    } else if (d <= 7) {
      score += 22;
      reasons.push(`échéance dans ${d} jours`);
    } else if (d <= 14) {
      score += 10;
      reasons.push(`échéance dans ${d} jours`);
    }
  }
  if (task.start_date && task.start_date <= today) {
    score += task.evening ? 10 : 15;
    reasons.push(task.evening ? 'prévue ce soir' : "prévue aujourd'hui");
    const late = daysBetween(task.start_date, today);
    if (late >= 3) {
      score += Math.min(late, 10);
      reasons.push(`repoussée depuis ${late} jours`);
    }
  }
  const tagHit = (task.tags || []).find((t) => URGENT_TAGS.includes(normalize(t)));
  if (tagHit) {
    score += 15;
    reasons.push(`tag « ${tagHit} »`);
  }
  if (task.start === 'inbox') {
    score += 3;
    reasons.push('à trier (Inbox)');
  }
  if (task.start === 'someday') {
    score -= 25;
  }
  if (task.created_at) {
    const age = daysBetween(task.created_at.slice(0, 10), today);
    if (age > 14) {
      score += Math.min(Math.floor(age / 14), 6);
      if (age > 30) reasons.push(`créée il y a ${age} jours`);
    }
  }
  const open = (task.checklist || []).filter((c) => !c.done).length;
  if (task.checklist?.length && open < task.checklist.length) {
    score += 4;
    reasons.push('déjà commencée');
  }
  if (task.timer_running) {
    score += 5;
    reasons.push('minuteur en cours');
  }
  return { score, reasons };
}

export function prioritize(store, { scope = 'active', project, area, limit = 15 } = {}) {
  const today = store.today();
  let tasks;
  if (project) tasks = store.listTasks({ view: 'project', project });
  else if (area) tasks = store.listTasks({ view: 'area', area });
  else if (scope === 'today') tasks = store.listTasks({ view: 'today' });
  else if (scope === 'all') tasks = store.listTasks({ view: 'all' });
  else {
    // « active » : tout ce qui est disponible maintenant + l'Inbox + ce qui a une échéance proche.
    const seen = new Map();
    for (const v of ['today', 'anytime', 'inbox']) for (const t of store.listTasks({ view: v })) seen.set(t.id, t);
    for (const t of store.listTasks({ view: 'upcoming' })) if (t.deadline && t.deadline <= addDays(today, 7)) seen.set(t.id, t);
    tasks = [...seen.values()];
  }
  return tasks
    .map((t) => ({ ...scoreFields(t), ...scoreTask(t, today) }))
    .sort((a, b) => b.score - a.score || (a.deadline || '9999').localeCompare(b.deadline || '9999'))
    .slice(0, Number(limit) || 15)
    .map((t, i) => ({ rank: i + 1, ...t }));
}

function scoreFields(t) {
  return {
    id: t.id,
    title: t.title,
    project: t.project_title || null,
    area: t.area_title || null,
    deadline: t.deadline,
    start_date: t.start_date,
    priority: t.priority,
    tags: t.tags,
  };
}

// Résumé structuré + texte en français.
export function summarize(store, { days = 7 } = {}) {
  const today = store.today();
  const counts = store.counts();
  const todayTasks = store.listTasks({ view: 'today' });
  const inbox = store.listTasks({ view: 'inbox' });
  const upcoming = store.listTasks({ view: 'upcoming' });
  const active = [...store.listTasks({ view: 'anytime' }), ...inbox, ...upcoming];
  const overdue = dedupe(active.concat(todayTasks)).filter((t) => t.deadline && t.deadline < today);
  const dueSoon = dedupe(active.concat(todayTasks)).filter((t) => t.deadline && t.deadline >= today && t.deadline <= addDays(today, 7));
  const scheduledSoon = upcoming.filter((t) => t.start_date && t.start_date > today && t.start_date <= addDays(today, 7));
  const top = prioritize(store, { limit: 7 });
  const from = addDays(today, -(days - 1));
  const completed = store.listTasks({ view: 'logbook', limit: 2000 }).filter((t) => t.completed_at && t.completed_at.slice(0, 10) >= from && t.status === 'completed');
  const time = store.timeReport({ from, to: today });
  const projects = store.listProjects();
  const stalled = projects.filter((p) => p.open_tasks === 0 && p.start === 'anytime');

  const L = [];
  L.push(`# Résumé du ${frDate(today)}`);
  L.push('');
  L.push(`- **Aujourd'hui** : ${todayTasks.length} tâche${s(todayTasks.length)}${todayTasks.filter((t) => t.evening).length ? ` (dont ${todayTasks.filter((t) => t.evening).length} ce soir)` : ''}`);
  L.push(`- **En retard** : ${overdue.length}`);
  L.push(`- **Échéances dans les 7 jours** : ${dueSoon.length}`);
  L.push(`- **Inbox à trier** : ${inbox.length}`);
  L.push(`- **Terminées sur ${days} jours** : ${completed.length}`);
  L.push(`- **Temps suivi sur ${days} jours** : ${time.total_human}`);
  if (overdue.length) {
    L.push('', '## En retard');
    for (const t of overdue.slice(0, 10)) L.push(`- ${t.title}${ctx(t)} (échéance ${frDate(t.deadline)})`);
  }
  if (top.length) {
    L.push('', '## Par quoi commencer');
    for (const t of top) L.push(`${t.rank}. ${t.title}${t.project ? ` — ${t.project}` : ''}${t.reasons.length ? ` _(${t.reasons.join(', ')})_` : ''}`);
  }
  if (todayTasks.length) {
    L.push('', "## Prévu aujourd'hui");
    for (const t of todayTasks.slice(0, 20)) L.push(`- ${t.evening ? '🌙 ' : ''}${t.title}${ctx(t)}`);
  }
  if (dueSoon.length) {
    L.push('', '## Échéances à venir');
    for (const t of dueSoon.slice(0, 10)) L.push(`- ${frDate(t.deadline)} : ${t.title}${ctx(t)}`);
  }
  if (scheduledSoon.length) {
    L.push('', '## Planifié cette semaine');
    for (const t of scheduledSoon.slice(0, 10)) L.push(`- ${frDate(t.start_date)} : ${t.title}${ctx(t)}`);
  }
  if (time.projects.length) {
    L.push('', `## Temps passé (${days} derniers jours)`);
    for (const p of time.projects.slice(0, 8)) L.push(`- ${p.project_title} : ${p.human} (${Math.round(p.share * 100)} %)`);
  }
  if (stalled.length) {
    L.push('', '## Projets sans prochaine action');
    for (const p of stalled.slice(0, 8)) L.push(`- ${p.title}`);
  }
  if (inbox.length > 5) L.push('', `💡 ${inbox.length} éléments attendent dans l'Inbox : un tri rapide aiderait.`);

  return {
    date: today,
    counts: { ...counts, overdue: overdue.length, due_this_week: dueSoon.length, completed_recently: completed.length },
    overdue: overdue.map(brief),
    today: todayTasks.map(brief),
    due_soon: dueSoon.map(brief),
    scheduled_this_week: scheduledSoon.map(brief),
    top_priorities: top,
    completed_recently: completed.slice(0, 30).map(brief),
    time: { total: time.total_human, projects: time.projects.map((p) => ({ project: p.project_title, time: p.human, seconds: p.seconds })) },
    stalled_projects: stalled.map((p) => p.title),
    text: L.join('\n'),
  };
}

function dedupe(list) {
  const m = new Map();
  for (const t of list) m.set(t.id, t);
  return [...m.values()];
}

function brief(t) {
  return {
    id: t.id,
    title: t.title,
    project: t.project_title || null,
    area: t.area_title || null,
    deadline: t.deadline,
    start_date: t.start_date,
    evening: t.evening,
    tags: t.tags,
    completed_at: t.completed_at || undefined,
  };
}

const ctx = (t) => (t.project_title ? ` — ${t.project_title}` : t.area_title ? ` — ${t.area_title}` : '');
const s = (n) => (n > 1 ? 's' : '');

export function frDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export { humanDuration };
