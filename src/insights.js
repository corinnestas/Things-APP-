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
    reasons.push('à classer');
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
  L.push(`- **À classer** : ${inbox.length}`);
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
  if (time.areas.length) {
    L.push('', `## Temps passé par projet (${days} derniers jours)`);
    for (const a of time.areas.slice(0, 8)) L.push(`- ${a.area_title} : ${a.human} (${Math.round(a.share * 100)} %)`);
  }
  if (time.projects.length) {
    L.push('', '## Temps par mission');
    for (const p of time.projects.slice(0, 8)) L.push(`- ${p.project_title} : ${p.human}`);
  }
  if (stalled.length) {
    L.push('', '## Missions sans prochaine action');
    for (const p of stalled.slice(0, 8)) L.push(`- ${p.title}`);
  }
  if (inbox.length > 5) L.push('', `💡 ${inbox.length} éléments attendent dans « À classer » : un tri rapide aiderait.`);

  return {
    date: today,
    counts: { ...counts, overdue: overdue.length, due_this_week: dueSoon.length, completed_recently: completed.length },
    overdue: overdue.map(brief),
    today: todayTasks.map(brief),
    due_soon: dueSoon.map(brief),
    scheduled_this_week: scheduledSoon.map(brief),
    top_priorities: top,
    completed_recently: completed.slice(0, 30).map(brief),
    time: {
      total: time.total_human,
      projects: time.areas.map((a) => ({ project: a.area_title, time: a.human, seconds: a.seconds })),
      missions: time.projects.map((p) => ({ mission: p.project_title, project: p.area_title, time: p.human, seconds: p.seconds })),
    },
    stalled_missions: stalled.map((p) => p.title),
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

// ---------- Matrice urgent / important (Eisenhower) ----------
const IMPORTANT_TAGS = ['important', 'prioritaire', 'priorite', 'priority', 'cle', 'key'];

export function eisenhower(store) {
  const today = store.today();
  const seen = new Map();
  for (const v of ['today', 'anytime', 'inbox', 'upcoming']) for (const t of store.listTasks({ view: v })) seen.set(t.id, t);
  const q = { do: [], plan: [], delegate: [], later: [] };
  for (const t of seen.values()) {
    const tags = (t.tags || []).map(normalize);
    const important = t.priority >= 2 || tags.some((x) => IMPORTANT_TAGS.includes(x));
    const dl = t.deadline ? daysBetween(today, t.deadline) : null;
    const urgent = (dl !== null && dl <= 2) || tags.some((x) => URGENT_TAGS.includes(x) && !IMPORTANT_TAGS.includes(x));
    const key = urgent && important ? 'do' : important ? 'plan' : urgent ? 'delegate' : 'later';
    q[key].push({ ...t, ...scoreTask(t, today) });
  }
  for (const k of Object.keys(q)) q[k].sort((a, b) => b.score - a.score);
  return q;
}

// ---------- Rapport journalier de productivité ----------
export function dailyReport(store, { date } = {}) {
  const day = date || store.today();
  const isToday = day === store.today();
  const settings = store.getSettings();
  const inDay = (iso) => iso && new Date(iso).toLocaleDateString('sv-SE') === day;

  const logbook = store.listTasks({ view: 'logbook', limit: 5000 });
  const completed = logbook.filter((t) => t.status === 'completed' && inDay(t.completed_at));
  const canceled = logbook.filter((t) => t.status === 'canceled' && inDay(t.completed_at));
  const remainingToday = isToday ? store.listTasks({ view: 'today' }) : [];
  const created = store.db.prepare('SELECT created_at FROM tasks WHERE trashed = 0').all().filter((r) => inDay(r.created_at)).length;
  const planned = completed.length + remainingToday.length;
  const overdue = store.counts().overdue;

  const time = store.timeReport({ from: day, to: day });
  const activity = store.activityForDay(day);
  const active = activity.filter((a) => !a.idle);
  const apps = {};
  for (const a of active) if (a.app) apps[a.app] = (apps[a.app] || 0) + 1;
  const hours = Array.from({ length: 24 }, () => 0);
  for (const a of active) hours[new Date(a.minute).getHours()] += 1;
  for (const e of store.timeEntries({ from: day, to: day })) {
    if (activity.length) break; // si le capteur tourne, on s'en sert pour la répartition horaire
    const start = new Date(e.started_at);
    const end = new Date(start.getTime() + (e.duration_seconds || 0) * 1000);
    for (let t = start.getTime(); t < end.getTime(); t += 60000) hours[new Date(t).getHours()] += 1;
  }

  const worked = Math.max(time.total_seconds, active.length * 60);
  const goal = (settings.daily_focus_goal_minutes || 240) * 60;
  const focusPart = Math.min(1, worked / goal);
  const taskPart = planned ? completed.length / planned : completed.length ? 1 : 0;
  const overduePart = 1 - Math.min(1, overdue / 5);
  const score = Math.round(100 * (0.4 * focusPart + 0.4 * taskPart + 0.2 * overduePart));
  const quiet = !planned && !completed.length && !worked;
  const label = quiet ? 'Journée calme' : score >= 80 ? 'Excellente journée' : score >= 60 ? 'Bonne journée' : score >= 40 ? 'Journée correcte' : 'Journée difficile';

  // Moyenne des 7 jours précédents (tâches terminées et temps suivi)
  const prev = [];
  for (let i = 1; i <= 7; i++) {
    const d = addDays(day, -i);
    const n = logbook.filter((t) => t.status === 'completed' && t.completed_at && new Date(t.completed_at).toLocaleDateString('sv-SE') === d).length;
    prev.push({ day: d, completed: n, seconds: store.timeReport({ from: d, to: d }).total_seconds });
  }
  const avgCompleted = prev.reduce((s, p) => s + p.completed, 0) / 7;
  const avgSeconds = prev.reduce((s, p) => s + p.seconds, 0) / 7;
  const tomorrow = store.listTasks({ view: 'upcoming' }).filter((t) => t.start_date === addDays(day, 1));
  const firstActive = active[0]?.minute;
  const lastActive = active.at(-1)?.minute;
  const hm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const peak = hours.indexOf(Math.max(...hours));

  const L = [];
  L.push(`# Rapport du ${frDate(day)}`);
  L.push('', `**${label}** · score ${score}/100`);
  L.push('');
  L.push(`- **Tâches terminées** : ${completed.length}${planned ? ` sur ${planned} prévues (${Math.round(taskPart * 100)} %)` : ''}${avgCompleted ? ` · moyenne 7 j : ${avgCompleted.toFixed(1)}` : ''}`);
  L.push(`- **Temps suivi** : ${humanDuration(time.total_seconds)}${avgSeconds ? ` · moyenne 7 j : ${humanDuration(avgSeconds)}` : ''}`);
  if (time.focus_sessions) L.push(`- **Sessions focus** : ${time.focus_sessions} (${humanDuration(time.focus_seconds)})`);
  if (active.length) L.push(`- **Temps actif sur le Mac** : ${humanDuration(active.length * 60)}${firstActive ? ` (de ${hm(firstActive)} à ${hm(lastActive)})` : ''}`);
  if (hours.some(Boolean)) L.push(`- **Pic d'activité** : ${peak} h – ${peak + 1} h`);
  L.push(`- **Nouvelles tâches** : ${created} · **en retard** : ${overdue}`);
  if (time.areas.length) {
    L.push('', '## Temps par projet');
    for (const a of time.areas) L.push(`- ${a.area_title} : ${a.human} (${Math.round(a.share * 100)} %)`);
  }
  if (time.projects.length) {
    L.push('', '## Temps par mission');
    for (const p of time.projects.slice(0, 10)) L.push(`- ${p.project_title}${p.area_title ? ` (${p.area_title})` : ''} : ${p.human}`);
  }
  if (completed.length) {
    L.push('', '## Terminé');
    for (const t of completed.slice(0, 25)) L.push(`- ${t.title}${t.project_title ? ` — ${t.project_title}` : t.area_title ? ` — ${t.area_title}` : ''}`);
  }
  if (remainingToday.length) {
    L.push('', '## Reste à faire');
    for (const t of remainingToday.slice(0, 15)) L.push(`- ${t.title}${t.project_title ? ` — ${t.project_title}` : ''}`);
  }
  const topApps = Object.entries(apps).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (topApps.length) {
    L.push('', '## Applications les plus utilisées');
    for (const [app, m] of topApps) L.push(`- ${app} : ${humanDuration(m * 60)}`);
  }
  if (tomorrow.length) {
    L.push('', '## Prévu demain');
    for (const t of tomorrow.slice(0, 10)) L.push(`- ${t.title}${t.project_title ? ` — ${t.project_title}` : ''}`);
  }
  const tips = [];
  if (worked < goal / 2 && isToday) tips.push(`Moins de la moitié de ton objectif de ${humanDuration(goal)} de travail suivi : lance le minuteur ou une session focus pour mieux mesurer.`);
  if (overdue) tips.push(`${overdue} tâche${overdue > 1 ? 's' : ''} en retard : replanifie-les ou abandonne-les pour alléger demain.`);
  if (remainingToday.length > 5) tips.push(`${remainingToday.length} tâches restent pour aujourd'hui : choisis-en 3 pour demain et repousse le reste.`);
  if (time.focus_seconds > 2 * 3600 && time.focus_sessions >= 4) tips.push('Belle concentration : pense à une vraie coupure ce soir.');
  if (tips.length) {
    L.push('', '## Conseils');
    for (const t of tips) L.push(`- ${t}`);
  }

  return {
    date: day,
    score,
    label,
    completed: completed.map((t) => ({ id: t.id, title: t.title, project: t.project_title, area: t.area_title })),
    canceled: canceled.length,
    planned,
    remaining_today: remainingToday.map((t) => ({ id: t.id, title: t.title, project: t.project_title })),
    created,
    overdue,
    time: { total: time.total_human, total_seconds: time.total_seconds, focus_seconds: time.focus_seconds, focus_sessions: time.focus_sessions, areas: time.areas, projects: time.projects },
    activity: active.length ? { active_seconds: active.length * 60, idle_minutes: activity.length - active.length, first: firstActive, last: lastActive, apps: topApps.map(([app, m]) => ({ app, seconds: m * 60 })) } : null,
    hours,
    average_7_days: { completed: avgCompleted, seconds: avgSeconds },
    history: prev.reverse(),
    tomorrow: tomorrow.map((t) => ({ id: t.id, title: t.title, project: t.project_title })),
    tips,
    text: L.join('\n'),
  };
}
