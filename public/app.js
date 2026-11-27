// Interface d'Ordo (JavaScript natif, sans framework).

// ---------- Utilitaires ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Erreur ${res.status}`);
  return data;
}
const GET = (p) => api('GET', p);
const POST = (p, b = {}) => api('POST', p, b);
const PATCH = (p, b) => api('PATCH', p, b);
const DEL = (p) => api('DELETE', p);

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayIso = () => isoDay();
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return isoDay(d); };
const diffDays = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000);

function dayLabel(iso, { long = false } = {}) {
  if (!iso) return '';
  const t = todayIso();
  const d = diffDays(t, iso);
  if (d === 0) return "Aujourd'hui";
  if (d === 1) return 'Demain';
  if (d === -1) return 'Hier';
  const date = parseDay(iso);
  if (!long && d > 1 && d < 7) return date.toLocaleDateString('fr-FR', { weekday: 'long' });
  const opts = { weekday: long ? 'long' : undefined, day: 'numeric', month: long ? 'long' : 'short' };
  if (date.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return date.toLocaleDateString('fr-FR', opts);
}

function duration(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${pad(m)}`;
  if (m) return `${m} min`;
  return `${s} s`;
}
const clock = (sec) => { const s = Math.max(0, Math.floor(sec)); return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };

function toast(msg, action) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { action.run(); el.remove(); };
    el.append(b);
  }
  $('#toasts').append(el);
  setTimeout(() => el.remove(), action ? 6000 : 3500);
}

function fail(e) { console.error(e); toast(e.message || String(e)); }

// ---------- Icônes ----------
const ICONS = {
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z"/>',
  today: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  upcoming: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  anytime: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  someday: '<path d="M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 4h18v4H3zM10 12h4"/>',
  logbook: '<path d="M5 4h11l3 3v13H5z"/><path d="M9 13l2 2 4-4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  time: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4"/>',
  summary: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  area: '<path d="M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  note: '<path d="M5 4h14v16H5zM8 9h8M8 13h8"/>',
  repeat: '<path d="M4 12a6 6 0 0 1 6-6h9l-3-3M20 12a6 6 0 0 1-6 6H5l3 3"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  checklist: '<path d="M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M12 20h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  matrix: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  focus: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
};
const COLORS = { ai: '#9b6bff', sparkle: '#9b6bff', matrix: '#d0564b', report: '#e08a3c', focus: '#d0564b', inbox: '#4a8fd6', today: 'var(--today)', upcoming: '#d0564b', anytime: '#4f9b8a', someday: 'var(--someday)', logbook: '#5d9a5a', trash: 'var(--muted)', time: 'var(--accent)', summary: '#8a6fc4', settings: 'var(--muted)', area: 'var(--muted)', tag: 'var(--muted)' };
function icon(name, size = 16, color) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color || COLORS[name] || 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
function ring(progress, size = 14) {
  const r = size / 2 - 1.5;
  const c = 2 * Math.PI * r;
  return `<svg class="progress-dot" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="1.6"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r / 2}" fill="none" stroke="var(--accent)" stroke-width="${r}" stroke-dasharray="${(progress * Math.PI * r).toFixed(2)} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}

// ---------- État ----------
const state = {
  view: { type: 'today' },
  counts: {},
  areas: [],
  projects: [],
  tags: [],
  tasks: [],
  project: null,
  selectedId: null,
  timer: null,
  showCompleted: false,
  timeRange: '7',
};

const VIEWS = {
  inbox: { title: 'À classer', icon: 'inbox' },
  today: { title: "Aujourd'hui", icon: 'today' },
  upcoming: { title: 'À venir', icon: 'upcoming' },
  anytime: { title: 'À tout moment', icon: 'anytime' },
  someday: { title: 'Un jour', icon: 'someday' },
  logbook: { title: 'Archive', icon: 'logbook' },
  trash: { title: 'Corbeille', icon: 'trash' },
  time: { title: 'Temps passé', icon: 'time' },
  summary: { title: 'Résumé & priorités', icon: 'summary' },
  report: { title: 'Rapport du jour', icon: 'report' },
  matrix: { title: 'Matrice des priorités', icon: 'matrix' },
  ai: { title: 'Assistant IA', icon: 'sparkle' },
  settings: { title: 'Réglages & import', icon: 'settings' },
};

// ---------- Navigation (URL #hash) ----------
function viewToHash(v) {
  if (v.type === 'project') return `#/project/${v.id}`;
  if (v.type === 'area') return `#/area/${v.id}`;
  if (v.type === 'tag') return `#/tag/${encodeURIComponent(v.name)}`;
  return `#/${v.type}`;
}
function hashToView() {
  const [, type, arg] = location.hash.split('/');
  if (type === 'project' && arg) return { type, id: arg };
  if (type === 'area' && arg) return { type, id: arg };
  if (type === 'tag' && arg) return { type, name: decodeURIComponent(arg) };
  if (VIEWS[type]) return { type };
  return { type: 'today' };
}
function go(view) {
  const h = viewToHash(view);
  if (location.hash !== h) location.hash = h;
  else route();
  document.body.classList.remove('nav-open');
}
window.addEventListener('hashchange', route);

async function route() {
  state.view = hashToView();
  state.selectedId = null;
  closeDetail();
  await refresh();
  $('#content').scrollTop = 0;
}

// ---------- Chargement ----------
async function loadSidebar() {
  const [counts, areas, projects, tags, timer] = await Promise.all([GET('/api/counts'), GET('/api/areas'), GET('/api/projects'), GET('/api/tags'), GET('/api/timer')]);
  Object.assign(state, { counts, areas, projects, tags, timer });
  renderSidebar();
  renderTimer();
}

async function loadView() {
  const v = state.view;
  state.project = null;
  if (['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'trash'].includes(v.type)) {
    state.tasks = await GET(`/api/tasks?view=${v.type}`);
  } else if (v.type === 'project') {
    state.project = await GET(`/api/projects/${v.id}`);
    state.tasks = state.project.tasks;
  } else if (v.type === 'area') {
    state.tasks = await GET(`/api/tasks?view=area&area_id=${v.id}`);
  } else if (v.type === 'tag') {
    state.tasks = await GET(`/api/tasks?view=tag&tag=${encodeURIComponent(v.name)}`);
  } else {
    state.tasks = [];
  }
}

async function refresh() {
  try {
    await Promise.all([loadSidebar(), loadView()]);
    renderMain();
    if (state.selectedId) {
      const t = state.tasks.find((x) => x.id === state.selectedId);
      if (t) renderDetail(t);
    }
  } catch (e) {
    fail(e);
  }
}

// ---------- Barre latérale ----------
function navItem({ label, iconHtml, count, alert, active, attrs = '', cls = '' }) {
  return `<button class="nav-item ${cls} ${active ? 'active' : ''}" ${attrs}>${iconHtml}<span>${esc(label)}</span>${count ? `<span class="count ${alert ? 'alert' : ''}">${count}</span>` : ''}</button>`;
}

function renderSidebar() {
  const v = state.view;
  const c = state.counts;
  const item = (type, count, alert) => navItem({ label: VIEWS[type].title, iconHtml: icon(VIEWS[type].icon), count, alert, active: v.type === type, attrs: `data-go="${type}" data-drop="${type}"` });
  $('#nav').innerHTML = [
    item('inbox', c.inbox),
    '<div class="nav-gap"></div>',
    item('today', c.today, !!c.overdue),
    item('upcoming'),
    item('anytime'),
    item('someday'),
    item('logbook'),
    '<div class="nav-gap"></div>',
    item('summary'),
    item('report'),
    item('matrix'),
    item('time'),
    item('ai', state.aiBusy ? '✦' : ''),
  ].join('');

  const byArea = new Map(state.areas.map((a) => [a.id, []]));
  const loose = [];
  for (const p of state.projects) (byArea.get(p.area_id) || loose).push(p);
  const projItem = (p) => navItem({ label: p.title, iconHtml: ring(p.progress), count: p.open_tasks || '', active: v.type === 'project' && v.id === p.id, cls: 'project', attrs: `data-project="${p.id}" data-drop="project:${p.id}"` });

  let html = '';
  if (loose.length) html += `<div class="nav-section">${loose.map(projItem).join('')}</div>`;
  for (const a of state.areas) {
    html += `<div class="nav-section">${navItem({ label: a.title, iconHtml: areaDot(a), count: a.open_tasks || '', active: v.type === 'area' && v.id === a.id, cls: `area ${a.ai_origin ? 'ai-text' : ''}`, attrs: `data-area="${a.id}" data-drop="area:${a.id}"` })}${byArea.get(a.id).map(projItem).join('')}</div>`;
  }
  const tags = state.tags.filter((t) => t.open_count > 0 || (v.type === 'tag' && v.name === t.title));
  if (tags.length) {
    html += `<div class="nav-section"><div class="nav-section-title">Tags</div>${tags.map((t) => navItem({ label: t.title, iconHtml: icon('tag'), count: t.open_count, active: v.type === 'tag' && v.name === t.title, attrs: `data-tag="${esc(t.title)}"` })).join('')}</div>`;
  }
  html += `<div class="nav-section">${item('trash', c.trash)}${item('settings')}</div>`;
  $('#sidebar-lists').innerHTML = html;
}

$('#sidebar').addEventListener('click', (e) => {
  const b = e.target.closest('.nav-item');
  if (!b) return;
  if (b.dataset.go) go({ type: b.dataset.go });
  else if (b.dataset.project) go({ type: 'project', id: b.dataset.project });
  else if (b.dataset.area) go({ type: 'area', id: b.dataset.area });
  else if (b.dataset.tag) go({ type: 'tag', name: b.dataset.tag });
});

// ---------- Minuteur ----------
function renderTimer() {
  const pill = $('#timer-pill');
  const t = state.timer;
  if (!t) { pill.hidden = true; return; }
  pill.hidden = false;
  t._startMs = Date.parse(t.started_at);
  pill.classList.toggle('focus', t.kind === 'focus');
  pill.innerHTML = `${icon(t.kind === 'focus' ? 'focus' : 'time', 16, '#fff')}<span class="t-title" title="${esc(t.task_title || t.project_title || t.area_title)}">${t.kind === 'focus' ? 'Focus · ' : ''}${esc(t.task_title || t.project_title || t.area_title || 'Minuteur')}</span><span class="t-time"></span><button id="timer-stop">Stop</button>`;
  tickTimer();
}
function tickTimer() {
  const t = state.timer;
  if (!t) return;
  const el = $('#timer-pill .t-time');
  if (!el) return;
  const elapsed = (Date.now() - t._startMs) / 1000;
  // Session focus : compte à rebours ; sinon temps écoulé.
  el.textContent = t.kind === 'focus' && t.planned_minutes ? clock(Math.max(0, t.planned_minutes * 60 - elapsed)) : clock(elapsed);
}
setInterval(tickTimer, 1000);
$('#timer-pill').addEventListener('click', async (e) => {
  if (e.target.id === 'timer-stop') {
    const r = await POST('/api/timer/stop').catch(fail);
    if (r) toast(`${duration(r.duration_seconds)} enregistrées sur ${r.task_title || r.project_title || r.area_title || 'ta session'}`);
    refresh();
  } else if (state.timer?.task_id) {
    openTask(state.timer.task_id);
  } else if (state.timer?.project_id) {
    go({ type: 'project', id: state.timer.project_id });
  }
});
async function startTimer(body) {
  try {
    await POST('/api/timer/start', body);
    refresh();
  } catch (e) { fail(e); }
}

// ---------- Rendu principal ----------
function setHeader(title, subtitle = '', actions = '', iconName) {
  $('#view-title').innerHTML = `${iconName ? icon(iconName, 24) : ''}${title}`;
  $('#view-subtitle').innerHTML = subtitle;
  $('#view-actions').innerHTML = actions;
}

function renderMain() {
  const v = state.view;
  const qa = $('#quick-add');
  qa.hidden = ['logbook', 'trash', 'time', 'summary', 'settings', 'report', 'matrix', 'ai'].includes(v.type);
  document.title = `${titleOf(v)} · Ordo`;
  if (v.type === 'project') return renderProject();
  if (v.type === 'area') return renderArea();
  if (v.type === 'time') return renderTime();
  if (v.type === 'summary') return renderSummary();
  if (v.type === 'settings') return renderSettings();
  if (v.type === 'report') return renderReport();
  if (v.type === 'matrix') return renderMatrix();
  if (v.type === 'ai') return renderAI();
  if (v.type === 'tag') {
    setHeader(`#${esc(v.name)}`, `${state.tasks.length} tâche${state.tasks.length > 1 ? 's' : ''}`, '', 'tag');
    return renderList(state.tasks);
  }
  const meta = VIEWS[v.type];
  const subtitles = {
    inbox: 'Tout ce qui vient d’arriver. Trie quand tu as un moment.',
    today: new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
    upcoming: 'Ce qui est planifié et les échéances à venir.',
    anytime: 'Tout ce que tu peux faire maintenant.',
    someday: 'Les idées et envies pour plus tard.',
    logbook: 'Tout ce qui est terminé ou annulé.',
    trash: '',
  };
  const actions = v.type === 'trash' && state.tasks.length ? '<button class="btn danger" data-act="empty-trash">Vider la corbeille</button>' : '';
  setHeader(meta.title, subtitles[v.type] || '', actions, meta.icon);

  if (v.type === 'today') {
    const day = state.tasks.filter((t) => !t.evening);
    const evening = state.tasks.filter((t) => t.evening);
    const top = `${onboardingCard()}<div id="ai-brief">${state.briefHtml || ''}</div>`;
    $('#content').innerHTML = top + (state.tasks.length ? group(null, day) + (evening.length ? group(`${icon('moon', 16, 'var(--evening)')} Ce soir`, evening) : '') : `<div class="empty"><span class="big">☀️</span>Rien de prévu aujourd'hui. Profite !</div>`);
    bindOnboarding();
    loadBriefing();
    return bindList();
  }
  if (v.type === 'upcoming') return renderUpcoming();
  if (v.type === 'anytime') return renderGrouped(state.tasks);
  if (v.type === 'someday') return renderGrouped(state.tasks);
  if (v.type === 'logbook') return renderLogbook();
  if (v.type === 'inbox' && !state.tasks.length) return empty('📥', 'Rien à classer. Bravo !');
  if (v.type === 'inbox') {
    renderList(state.tasks);
    $('#content').insertAdjacentHTML('afterbegin', `<div class="ai-inline"><button class="btn ai-btn" data-act="optimize-inbox">${icon('sparkle', 14, 'currentColor')} Trier avec l’IA</button><span class="reasons">L’IA propose un projet, un meilleur titre ou une date pour chaque élément. Tu valides.</span></div>`);
    return;
  }
  return renderList(state.tasks);
}

function titleOf(v) {
  if (v.type === 'project') return state.project?.title || 'Mission';
  if (v.type === 'area') return state.areas.find((a) => a.id === v.id)?.title || 'Projet';
  if (v.type === 'tag') return `#${v.name}`;
  return VIEWS[v.type]?.title || 'Ordo';
}

function empty(emoji, text) {
  $('#content').innerHTML = `<div class="empty"><span class="big">${emoji}</span>${esc(text)}</div>`;
}

function renderList(tasks) {
  if (!tasks.length) return empty('✨', 'Aucune tâche ici.');
  $('#content').innerHTML = group(null, tasks);
  bindList();
}

// Regroupe par zone puis projet (vues À tout moment / Un jour), comme une liste structurée.
function renderGrouped(tasks) {
  if (!tasks.length) return empty('✨', 'Aucune tâche ici.');
  const groups = new Map();
  for (const t of tasks) {
    const key = t.project_id ? `p:${t.project_id}` : t.area_id ? `a:${t.area_id}` : '_';
    if (!groups.has(key)) groups.set(key, { t, items: [] });
    groups.get(key).items.push(t);
  }
  let html = '';
  for (const [key, g] of groups) {
    let title = null;
    if (key.startsWith('p:')) title = `<a href="#/project/${g.t.project_id}" style="color:inherit;text-decoration:none">${ring(state.projects.find((p) => p.id === g.t.project_id)?.progress || 0, 15)} ${esc(g.t.project_title)}</a>${g.t.area_title ? `<span class="sub">${esc(g.t.area_title)}</span>` : ''}`;
    else if (key.startsWith('a:')) title = `${icon('area')} ${esc(g.t.area_title)}`;
    html += group(title, g.items, { hideProject: true });
  }
  $('#content').innerHTML = html;
  bindList();
}

function renderUpcoming() {
  const t0 = todayIso();
  if (!state.tasks.length) return empty('📅', 'Rien de planifié pour le moment.');
  const byDay = new Map();
  for (const t of state.tasks) {
    const d = t.start_date && t.start_date > t0 ? t.start_date : t.deadline;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(t);
  }
  let html = '';
  for (const [d, items] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    const date = parseDay(d);
    const label = diffDays(t0, d) === 1 ? 'Demain' : date.toLocaleDateString('fr-FR', { weekday: 'long' });
    html += group(`<span style="font-size:20px">${date.getDate()}</span> ${esc(label)} <span class="sub">${date.toLocaleDateString('fr-FR', { month: 'long', year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })}</span>`, items, { upcomingDay: d });
  }
  $('#content').innerHTML = html;
  bindList();
}

function renderLogbook() {
  if (!state.tasks.length) return empty('📘', 'L’archive est vide pour le moment.');
  const byDay = new Map();
  for (const t of state.tasks) {
    const d = (t.completed_at || '').slice(0, 10) ? isoDay(new Date(t.completed_at)) : '?';
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(t);
  }
  $('#content').innerHTML = [...byDay].map(([d, items]) => group(esc(dayLabel(d, { long: true })), items)).join('');
  bindList();
}

function group(title, tasks, opts = {}) {
  return `<div class="group">${title ? `<div class="group-title">${title}</div>` : ''}<div class="task-list">${tasks.map((t) => taskRow(t, opts)).join('')}</div></div>`;
}

function taskRow(t, opts = {}) {
  const t0 = todayIso();
  const meta = [];
  const v = state.view.type;
  if (t.priority) meta.push(`<span class="badge prio p${t.priority}" title="Priorité">${'!'.repeat(t.priority)}</span>`);
  if (v !== 'today' && t.status === 'open' && t.start_date && t.start_date <= t0) meta.push(`<span class="badge ${t.evening ? 'evening' : 'today'}">${icon(t.evening ? 'moon' : 'today', 13, 'currentColor')}</span>`);
  if (v !== 'upcoming' && t.start_date && t.start_date > t0) meta.push(`<span class="badge">${icon('upcoming', 12, 'currentColor')} ${esc(dayLabel(t.start_date))}</span>`);
  if (!opts.hideProject && v !== 'project') {
    if (t.project_title) meta.push(`<span>${esc(t.project_title)}</span>`);
    else if (t.area_title && v !== 'area') meta.push(`<span>${esc(t.area_title)}</span>`);
  }
  if (t.repeat) meta.push(`<span title="Répétition">${icon('repeat', 12, 'currentColor')}</span>`);
  if (t.reminder) meta.push(`<span title="Rappel">${icon('bell', 12, 'currentColor')} ${t.reminder}</span>`);
  if (t.notes) meta.push(`<span class="t-notes-ico" title="Notes">${icon('note', 12, 'currentColor')}</span>`);
  if (t.checklist.length) meta.push(`<span>${icon('checklist', 12, 'currentColor')} ${t.checklist.filter((c) => c.done).length}/${t.checklist.length}</span>`);
  for (const tag of t.tags) meta.push(`<span class="badge tag">${esc(tag)}</span>`);
  if (t.time_spent_seconds || t.timer_running) meta.push(`<span class="badge timer ${t.timer_running ? 'running' : ''}">${icon('time', 12, 'currentColor')} ${t.timer_running ? 'en cours' : duration(t.time_spent_seconds)}</span>`);
  if (t.deadline && t.status === 'open') {
    const d = diffDays(t0, t.deadline);
    const cls = d < 0 ? 'overdue' : d <= 2 ? 'soon' : '';
    const txt = d < 0 ? `en retard de ${-d} j` : d === 0 ? "échéance aujourd'hui" : `${d} j restant${d > 1 ? 's' : ''}`;
    meta.push(`<span class="badge deadline ${cls}" title="Échéance ${esc(dayLabel(t.deadline, { long: true }))}">${icon('flag', 12, 'currentColor')} ${txt}</span>`);
  }
  if (t.completed_at && v === 'logbook' && t.project_title) { /* déjà affiché */ }
  if (t.ai_origin) meta.unshift(`<span class="badge ai-badge" title="${esc(t.ai_reason || 'Proposée par l’IA')}">${icon('sparkle', 11, 'currentColor')} ${esc(AI_SOURCES[t.ai_origin] || 'IA')}</span>`);
  else if (aiRecent(t)) meta.unshift(`<span class="badge ai-badge soft" title="${esc(t.ai_reason || 'Modifiée par l’IA')}">${icon('sparkle', 11, 'currentColor')} modifiée par l’IA</span>`);
  const checkCls = t.status === 'completed' ? 'done' : t.status === 'canceled' ? 'canceled' : '';
  const draggable = ['inbox', 'today', 'anytime', 'someday', 'project', 'area', 'tag'].includes(v) && t.status === 'open';
  const aiCls = t.ai_origin ? 'ai' : aiRecent(t) ? 'ai-touched' : '';
  return `<div class="task ${aiCls} ${t.status !== 'open' ? 'is-done' : ''} ${state.selectedId === t.id ? 'selected' : ''}" data-id="${t.id}" ${draggable ? 'draggable="true"' : ''}>
    <button class="check ${checkCls}" data-check aria-label="${t.status === 'open' ? 'Terminer' : 'Rouvrir'}"></button>
    <div class="task-body"><div class="t-title">${esc(t.title)}</div><div class="t-meta">${meta.join('')}</div></div>
    <div class="t-right">${t.status === 'open' && !t.trashed ? `<button class="icon-btn" data-timer title="${t.timer_running ? 'Arrêter le minuteur' : 'Démarrer le minuteur'}">${icon(t.timer_running ? 'stop' : 'play', 14, 'currentColor')}</button>` : ''}</div>
  </div>`;
}

function bindList() {
  for (const row of $$('#content .task')) {
    row.addEventListener('click', (e) => {
      const id = row.dataset.id;
      if (e.target.closest('[data-check]')) return toggleTask(id, row);
      if (e.target.closest('[data-timer]')) {
        const t = findTask(id);
        return t?.timer_running ? POST('/api/timer/stop').then(refresh, fail) : startTimer({ task_id: id });
      }
      openTask(id);
    });
    if (row.draggable) {
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/ordo-task', row.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (e) => {
        if (!e.dataTransfer.types.includes('text/ordo-task')) return;
        e.preventDefault();
        row.classList.add('drop-before');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drop-before'));
      row.addEventListener('drop', async (e) => {
        e.preventDefault();
        row.classList.remove('drop-before');
        const id = e.dataTransfer.getData('text/ordo-task');
        if (!id || id === row.dataset.id) return;
        const ids = state.tasks.map((t) => t.id).filter((x) => x !== id);
        ids.splice(ids.indexOf(row.dataset.id), 0, id);
        // Si on dépose sur une autre section d'un projet, la tâche change de section.
        const target = findTask(row.dataset.id);
        const moved = findTask(id);
        try {
          if (state.view.type === 'project' && target && moved && target.heading_id !== moved.heading_id) await PATCH(`/api/tasks/${id}`, { heading_id: target.heading_id || '' });
          await POST('/api/tasks/reorder', { ids });
          refresh();
        } catch (err) { fail(err); }
      });
    }
  }
}

// Glisser une tâche sur un élément de la barre latérale pour la déplacer.
$('#sidebar').addEventListener('dragover', (e) => {
  const b = e.target.closest('[data-drop]');
  if (!b || !e.dataTransfer.types.includes('text/ordo-task')) return;
  e.preventDefault();
  $$('.drop-target').forEach((x) => x.classList.remove('drop-target'));
  b.classList.add('drop-target');
});
$('#sidebar').addEventListener('dragleave', (e) => e.target.closest('[data-drop]')?.classList.remove('drop-target'));
$('#sidebar').addEventListener('drop', async (e) => {
  const b = e.target.closest('[data-drop]');
  $$('.drop-target').forEach((x) => x.classList.remove('drop-target'));
  if (!b) return;
  e.preventDefault();
  const id = e.dataTransfer.getData('text/ordo-task');
  if (!id) return;
  const [kind, ref] = b.dataset.drop.split(':');
  const patch = {
    inbox: { when: 'inbox', project_id: '', area_id: '' },
    today: { when: 'today' },
    upcoming: { when: 'tomorrow' },
    anytime: { when: 'anytime' },
    someday: { when: 'someday' },
    project: { project_id: ref },
    area: { area_id: ref },
  }[kind];
  try {
    if (kind === 'logbook') await POST(`/api/tasks/${id}/complete`);
    else if (kind === 'trash') await POST(`/api/tasks/${id}/trash`);
    else if (patch) await PATCH(`/api/tasks/${id}`, patch);
    refresh();
  } catch (err) { fail(err); }
});

function findTask(id) {
  return state.tasks.find((t) => t.id === id);
}

async function toggleTask(id, row) {
  const t = findTask(id);
  try {
    if (!t || t.status !== 'open') {
      await POST(`/api/tasks/${id}/reopen`);
      return refresh();
    }
    row?.querySelector('.check')?.classList.add('done');
    row?.classList.add('completing');
    const r = await POST(`/api/tasks/${id}/complete`);
    toast(`« ${t.title} » terminée${r.next_occurrence ? ' (prochaine occurrence planifiée)' : ''}`, {
      label: 'Annuler',
      run: async () => {
        await POST(`/api/tasks/${id}/reopen`);
        if (r.next_occurrence) await DEL(`/api/tasks/${r.next_occurrence.id}`);
        refresh();
      },
    });
    setTimeout(refresh, 600);
  } catch (e) { fail(e); }
}

// ---------- Vue projet ----------
function renderProject() {
  const p = state.project;
  const open = p.tasks.filter((t) => t.status === 'open');
  const done = p.tasks.filter((t) => t.status !== 'open');
  const sub = [];
  if (p.area_title) sub.push(`<a href="#/area/${p.area_id}" style="color:inherit">${areaDot(state.areas.find((a) => a.id === p.area_id))} ${esc(p.area_title)}</a>`);
  if (p.deadline) sub.push(`${icon('flag', 12, 'currentColor')} échéance ${esc(dayLabel(p.deadline, { long: true }))}`);
  if (p.start === 'someday') sub.push('Un jour');
  else if (p.start_date && p.start_date > todayIso()) sub.push(`commence ${esc(dayLabel(p.start_date))}`);
  sub.push(`${p.completed_tasks}/${p.completed_tasks + p.open_tasks} terminées`);
  if (p.time_spent_seconds) sub.push(`${icon('time', 12, 'currentColor')} ${duration(p.time_spent_seconds)}`);
  const timerOn = state.timer && state.timer.project_id === p.id && !state.timer.task_id;
  setHeader(
    `${ring(p.progress, 22)}<span contenteditable="true" id="project-title" spellcheck="false">${esc(p.title)}</span>`,
    `<div>${sub.map((x) => `<span class="sub-item">${x}</span>`).join(' · ')}</div><textarea id="project-notes" rows="1" placeholder="Notes de la mission…">${esc(p.notes)}</textarea>`,
    `<button class="btn" data-act="project-timer">${icon(timerOn ? 'stop' : 'play', 13, 'currentColor')} ${timerOn ? 'Stop' : 'Minuteur'}</button>
     <button class="btn ai-btn" data-act="optimize-project">${icon('sparkle', 13, 'currentColor')} Optimiser</button>
     <button class="btn" data-act="add-heading">+ Section</button>
     <button class="btn" data-act="project-menu">…</button>
     ${p.status === 'open' ? '<button class="btn primary" data-act="complete-project">Terminer</button>' : '<button class="btn" data-act="reopen-project">Rouvrir</button>'}`,
  );
  autoGrow($('#project-notes'));
  const head = (h) => `<span>${esc(h.title)}</span><span class="actions"><button class="icon-btn" data-heading-rename="${h.id}" title="Renommer">✎</button><button class="icon-btn" data-heading-delete="${h.id}" title="Supprimer la section">${icon('x', 13, 'currentColor')}</button></span>`;
  let html = group(null, open.filter((t) => !t.heading_id));
  for (const h of p.headings) {
    const items = open.filter((t) => t.heading_id === h.id);
    html += `<div class="group"><div class="group-title heading">${head(h)}</div><div class="task-list">${items.map((t) => taskRow(t)).join('')}</div>
      <form class="heading-add" data-heading="${h.id}"><input placeholder="+ Ajouter à « ${esc(h.title)} »" style="border:0;background:none;outline:none;padding:6px 12px 6px 40px;width:100%;color:var(--muted)"></form></div>`;
  }
  if (done.length) {
    html += `<div class="group"><button class="ghost-btn" data-act="toggle-done">${state.showCompleted ? 'Masquer' : 'Afficher'} les ${done.length} élément${done.length > 1 ? 's' : ''} terminé${done.length > 1 ? 's' : ''}</button>${state.showCompleted ? `<div class="task-list">${done.map((t) => taskRow(t)).join('')}</div>` : ''}</div>`;
  }
  if (!open.length && !p.headings.length && !done.length) html = `<div class="empty"><span class="big">🗂️</span>Mission vide : ajoute une première tâche ci-dessus, ou dicte-les 🎙️.</div>`;
  $('#content').innerHTML = html;
  bindList();

  $('#project-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#project-title').addEventListener('blur', (e) => {
    const title = e.target.textContent.trim();
    if (title && title !== p.title) PATCH(`/api/projects/${p.id}`, { title }).then(loadSidebar, fail);
  });
  $('#project-notes').addEventListener('input', (e) => autoGrow(e.target));
  $('#project-notes').addEventListener('change', (e) => PATCH(`/api/projects/${p.id}`, { notes: e.target.value }).catch(fail));
  for (const f of $$('.heading-add')) {
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = f.querySelector('input');
      if (!input.value.trim()) return;
      await POST('/api/tasks', { ...parseQuick(input.value), project_id: p.id, heading_id: f.dataset.heading }).catch(fail);
      input.value = '';
      refresh();
    });
  }
}

function autoGrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

// ---------- Vue zone ----------
function renderArea() {
  const a = state.areas.find((x) => x.id === state.view.id);
  if (!a) return empty('🤷', 'Projet introuvable.');
  const projects = state.projects.filter((p) => p.area_id === a.id);
  setHeader(
    `<label class="area-color" title="Couleur du projet" style="background:${esc(a.color || 'var(--accent)')}"><input type="color" id="area-color" value="${esc(a.color || '#356b5c')}"></label><span contenteditable="true" id="area-title" spellcheck="false">${esc(a.title)}</span>`,
    `${projects.length} mission${projects.length > 1 ? 's' : ''} · ${state.tasks.length} tâche${state.tasks.length > 1 ? 's' : ''} directe${state.tasks.length > 1 ? 's' : ''}${a.time_spent_seconds ? ` · ${icon('time', 12, 'currentColor')} ${duration(a.time_spent_seconds)}` : ''}`,
    `<button class="btn" data-act="new-project-in-area">+ Mission</button><button class="btn ai-btn" data-act="optimize-area">${icon('sparkle', 13, 'currentColor')} Optimiser</button><button class="btn danger" data-act="delete-area">Supprimer</button>`,
  );
  let html = '';
  if (projects.length) {
    html += `<div class="project-cards">${projects.map((p) => `<button class="project-card" data-project-card="${p.id}">${ring(p.progress, 22)}<div><div>${esc(p.title)}</div><div class="pc-meta">${p.open_tasks} à faire${p.deadline ? ` · échéance ${esc(dayLabel(p.deadline))}` : ''}${p.time_spent_seconds ? ` · ${duration(p.time_spent_seconds)}` : ''}</div></div></button>`).join('')}</div>`;
  }
  html += state.tasks.length ? group('Tâches', state.tasks) : '';
  $('#content').innerHTML = html || '<div class="empty"><span class="big">🧭</span>Ajoute des missions ou des tâches à ce projet.</div>';
  $('#area-color').onchange = (e) => PATCH(`/api/areas/${a.id}`, { color: e.target.value }).then(loadSidebar).then(renderArea, fail);
  bindList();
  for (const c of $$('[data-project-card]')) c.onclick = () => go({ type: 'project', id: c.dataset.projectCard });
  $('#area-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#area-title').addEventListener('blur', (e) => {
    const title = e.target.textContent.trim();
    if (title && title !== a.title) PATCH(`/api/areas/${a.id}`, { title }).then(loadSidebar, fail);
  });
}

// ---------- Vue temps ----------
async function renderTime() {
  const ranges = { 1: "Aujourd'hui", 7: '7 jours', 30: '30 jours', 365: '12 mois' };
  const days = Number(state.timeRange);
  const from = addDays(todayIso(), -(days - 1));
  setHeader('Temps passé', 'Par projet, par jour et par tâche.', `<div class="seg">${Object.entries(ranges).map(([k, l]) => `<button data-range="${k}" class="${state.timeRange === k ? 'on' : ''}">${l}</button>`).join('')}</div>`, 'time');
  $('#content').innerHTML = '<div class="empty">Chargement…</div>';
  const [r, entries] = await Promise.all([GET(`/api/time/report?from=${from}`), GET(`/api/time/entries?from=${from}`)]);
  const max = Math.max(1, ...r.projects.map((p) => p.seconds));
  const maxA = Math.max(1, ...r.areas.map((a) => a.seconds));
  const dayMap = Object.fromEntries(r.days.map((d) => [d.day, d.seconds]));
  const showDays = Math.min(days, 31);
  const dayList = Array.from({ length: showDays }, (_, i) => addDays(todayIso(), -(showDays - 1 - i)));
  const maxDay = Math.max(1, ...dayList.map((d) => dayMap[d] || 0));
  const activeDays = r.days.filter((d) => d.seconds > 0).length;

  const projectOptions = state.areas.map((a) => `<optgroup label="${esc(a.title)}"><option value="area:${a.id}">${esc(a.title)} (projet entier)</option>${state.projects.filter((p) => p.area_id === a.id).map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</optgroup>`).join('') + state.projects.filter((p) => !p.area_id).map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('');
  let html = `<div class="stat-row">
      <div class="stat"><div class="v">${duration(r.total_seconds)}</div><div class="l">au total</div></div>
      <div class="stat"><div class="v">${r.areas.filter((a) => a.area_id).length}</div><div class="l">projets suivis</div></div>
      <div class="stat"><div class="v">${r.focus_sessions || 0}</div><div class="l">sessions focus (${duration(r.focus_seconds || 0)})</div></div>
      <div class="stat"><div class="v">${duration(activeDays ? r.total_seconds / activeDays : 0)}</div><div class="l">par jour travaillé</div></div>
      <div class="stat"><div class="v">${r.running ? clock(r.running.elapsed_seconds) : '—'}</div><div class="l">${r.running ? esc(r.running.task_title || r.running.project_title) : 'aucun minuteur en cours'}</div></div>
    </div>`;
  html += `<div class="group"><div class="group-title">Par projet</div><div class="bars">${r.areas.length ? r.areas.map((a) => `<div class="bar-row"><span class="name">${a.area_id ? `<a href="#/area/${a.area_id}" style="color:inherit">${esc(a.area_title)}</a>` : esc(a.area_title)}</span><div class="bar-track"><div class="bar" style="width:${(a.seconds / maxA) * 100}%;background:${esc(a.color || 'var(--accent)')}"></div></div><span class="val">${duration(a.seconds)} · ${Math.round(a.share * 100)} %</span></div>`).join('') : '<div class="empty" style="padding:20px">Aucun temps enregistré sur cette période. Lance un minuteur ou une session focus depuis une tâche (▶).</div>'}</div></div>`;
  if (r.projects.length) html += `<div class="group"><div class="group-title">Par mission</div><div class="bars">${r.projects.length ? r.projects.map((p) => `<div class="bar-row"><span class="name">${p.project_id ? `<a href="#/project/${p.project_id}" style="color:inherit">${esc(p.project_title)}</a>` : esc(p.project_title)}</span><div class="bar-track"><div class="bar" style="width:${(p.seconds / max) * 100}%"></div></div><span class="val">${duration(p.seconds)} · ${Math.round(p.share * 100)} %</span></div>`).join('') : ''}</div></div>`;
  if (days > 1) {
    html += `<div class="group"><div class="group-title">Par jour</div><div class="days-chart">${dayList.map((d) => `<div class="day-col" title="${esc(dayLabel(d, { long: true }))} : ${duration(dayMap[d] || 0)}"><div class="b" style="height:${((dayMap[d] || 0) / maxDay) * 90}%"></div><div class="d">${showDays <= 7 ? parseDay(d).toLocaleDateString('fr-FR', { weekday: 'short' }) : parseDay(d).getDate()}</div></div>`).join('')}</div></div>`;
  }
  if (r.top_tasks.length) {
    html += `<div class="group"><div class="group-title">Tâches les plus longues</div>${r.top_tasks.map((t) => `<div class="entry"><span class="what">${esc(t.task_title)} <span style="color:var(--muted)">${t.project_title ? `· ${esc(t.project_title)}` : ''}</span></span><span class="dur">${duration(t.seconds)}</span></div>`).join('')}</div>`;
  }
  html += `<div class="group"><div class="group-title">Ajouter du temps à la main</div>
    <form class="inline-form" id="log-form"><select name="project_id" required><option value="">Projet ou mission…</option>${projectOptions}</select>
    <input name="minutes" type="number" min="1" placeholder="minutes" required style="width:90px"><input name="date" type="date" value="${todayIso()}"><input name="note" placeholder="Note (facultatif)"><button class="btn primary">Ajouter</button></form></div>`;
  html += `<div class="group"><div class="group-title">Entrées <span class="sub">${entries.length}</span></div>${entries.slice(0, 200).map((e) => `<div class="entry"><span class="when">${new Date(e.started_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${new Date(e.started_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span><span class="what">${esc(e.task_title || e.project_title || 'Sans projet')} ${e.task_title && e.project_title ? `<span style="color:var(--muted)">· ${esc(e.project_title)}</span>` : ''}${e.note ? `<span style="color:var(--muted)"> — ${esc(e.note)}</span>` : ''}</span><span class="dur">${e.ended_at ? duration(e.duration_seconds) : 'en cours'}</span><button class="icon-btn" data-del-entry="${e.id}" title="Supprimer">${icon('x', 13, 'currentColor')}</button></div>`).join('') || '<div class="empty" style="padding:20px">Aucune entrée.</div>'}</div>`;
  $('#content').innerHTML = html;
  $('#log-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const target = f.project_id.startsWith('area:') ? { area_id: f.project_id.slice(5), project_id: undefined } : {};
      await POST('/api/time', { ...f, ...target, minutes: Number(f.minutes) });
      toast('Temps ajouté');
      renderTime();
      loadSidebar();
    } catch (err) { fail(err); }
  });
  for (const b of $$('[data-del-entry]')) b.onclick = async () => { await DEL(`/api/time/${b.dataset.delEntry}`).catch(fail); renderTime(); };
}

// ---------- Vue résumé ----------
function markdown(md) {
  const lines = String(md || '').split('\n');
  let html = '';
  let list = null;
  let quote = [];
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|\s|\()_(.+?)_(?=$|[\s.,;:)])/g, '$1<em>$2</em>');
  const flushQuote = () => { if (quote.length) { html += `<blockquote class="quote">${quote.map((q) => inline(q.trim())).join('<br>')}</blockquote>`; quote = []; } };
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, '');
    let m;
    if ((m = l.match(/^>\s?(.*)/))) { close(); quote.push(m[1]); continue; }
    flushQuote();
    if (list && /^\s{2,}\S/.test(raw)) { html = html.replace(/<\/li>$/, `<div class="li-sub">${inline(l.trim())}</div></li>`); continue; }
    if ((m = l.match(/^(#{1,3}) (.*)/))) { close(); html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else if ((m = l.match(/^- (.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\d+\. (.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; }
    else if (l.trim()) { close(); html += `<p>${inline(l)}</p>`; }
    else close();
  }
  flushQuote();
  close();
  return html;
}

async function renderSummary() {
  setHeader('Résumé & priorités', 'Un point sur ce qui compte, et par quoi commencer.', '<button class="btn" data-act="copy-summary">Copier le résumé</button>', 'summary');
  $('#content').innerHTML = '<div class="empty">Calcul…</div>';
  const [s, prio] = await Promise.all([GET('/api/summary'), GET('/api/prioritize?limit=20')]);
  state.summaryText = s.text;
  let html = `<div class="group"><div class="group-title">Par quoi commencer <span class="sub">classement automatique : échéances, retard, priorité, tags urgents, ancienneté</span></div>`;
  html += prio.length
    ? prio.map((t) => `<div class="prio-row" data-open="${t.id}"><span class="prio-rank">${t.rank}</span><div style="flex:1;min-width:0"><div>${esc(t.title)} ${t.project ? `<span style="color:var(--muted)">· ${esc(t.project)}</span>` : ''}</div><div class="reasons">${esc(t.reasons.join(' · ') || 'rien d’urgent')}</div></div>
      <button class="btn small" data-plan="${t.id}">${t.start_date && t.start_date <= todayIso() ? "Déjà aujourd'hui" : "→ Aujourd'hui"}</button><span class="prio-score" title="Score">${t.score}</span></div>`).join('')
    : '<div class="empty" style="padding:20px">Rien à prioriser.</div>';
  html += '</div>';
  html += `<div class="summary">${markdown(s.text)}</div>`;
  html += `<div class="card ai-card"><h3>${icon('sparkle', 14, 'currentColor')} Aller plus loin avec l’IA</h3><p>Ton assistant local (Qwen) prépare un briefing chaque matin dans « Aujourd'hui » et peut agir pour toi : bouton « Demander à l’IA » en bas de l’écran. Avec le connecteur MCP (Réglages), Claude peut aussi lire et modifier tes tâches. Tout ce que fait une IA est marqué de ce dégradé.</p></div>`;
  $('#content').innerHTML = html;
  for (const r of $$('[data-open]')) r.addEventListener('click', (e) => { if (!e.target.closest('[data-plan]')) openTask(r.dataset.open); });
  for (const b of $$('[data-plan]')) b.onclick = async () => { await PATCH(`/api/tasks/${b.dataset.plan}`, { when: 'today' }).catch(fail); toast("Ajoutée à Aujourd'hui"); loadSidebar(); renderSummary(); };
}

// ---------- Réglages : voir plus bas (renderSettings) ----------

// ---------- Panneau de détail ----------
async function openTask(id) {
  try {
    const t = findTask(id) || (await GET(`/api/tasks/${id}`));
    state.selectedId = id;
    $$('#content .task').forEach((r) => r.classList.toggle('selected', r.dataset.id === id));
    renderDetail(await GET(`/api/tasks/${id}`) || t);
  } catch (e) { fail(e); }
}

function closeDetail() {
  $('#detail').hidden = true;
  state.selectedId = null;
  $$('#content .task.selected').forEach((r) => r.classList.remove('selected'));
}

function whenValue(t) {
  if (t.start === 'inbox' && !t.start_date) return 'inbox';
  if (t.start === 'someday' && !t.start_date) return 'someday';
  if (!t.start_date) return 'anytime';
  if (t.start_date === todayIso()) return t.evening ? 'evening' : 'today';
  return 'date';
}

function renderDetail(t) {
  const d = $('#detail');
  d.hidden = false;
  const projOpts = ['<option value="">— Aucun —</option>']
    .concat(state.areas.map((a) => {
      const ps = state.projects.filter((p) => p.area_id === a.id);
      return ps.length ? `<optgroup label="${esc(a.title)}">${ps.map((p) => `<option value="${p.id}" ${p.id === t.project_id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</optgroup>` : '';
    }))
    .concat(state.projects.filter((p) => !p.area_id).map((p) => `<option value="${p.id}" ${p.id === t.project_id ? 'selected' : ''}>${esc(p.title)}</option>`));
  if (t.project_id && !state.projects.some((p) => p.id === t.project_id)) projOpts.push(`<option value="${t.project_id}" selected>${esc(t.project_title)}</option>`);
  const proj = state.project?.id === t.project_id ? state.project : null;
  const w = whenValue(t);
  const rep = t.repeat || { every: 1, unit: '' };
  d.innerHTML = `
    <div class="d-top">
      <button class="check ${t.status === 'completed' ? 'done' : t.status === 'canceled' ? 'canceled' : ''}" id="d-check" style="margin-top:4px"></button>
      <textarea class="d-title" id="d-title" rows="1">${esc(t.title)}</textarea>
      <button class="icon-btn" id="d-close" aria-label="Fermer">${icon('x', 16, 'currentColor')}</button>
    </div>
    ${t.ai_origin || aiRecent(t) ? `<div class="ai-banner">${icon('sparkle', 14, 'currentColor')}<div><b>${t.ai_origin ? `Proposée par l’IA ${esc(AI_FROM[t.ai_origin] || '')}` : 'Modifiée par l’IA'}</b>${t.ai_reason ? `<div>${esc(t.ai_reason)}</div>` : ''}</div><button class="btn small" id="d-adopt" title="Retirer le marquage IA">C’est la mienne ✓</button></div>` : ''}
    <textarea class="d-notes" id="d-notes" placeholder="Notes">${esc(t.notes)}</textarea>

    <div class="d-field"><label>Quand</label><div class="d-row">
      <select id="d-when">
        <option value="inbox" ${w === 'inbox' ? 'selected' : ''}>À classer</option>
        <option value="today" ${w === 'today' ? 'selected' : ''}>Aujourd'hui</option>
        <option value="evening" ${w === 'evening' ? 'selected' : ''}>Ce soir</option>
        <option value="anytime" ${w === 'anytime' ? 'selected' : ''}>À tout moment</option>
        <option value="someday" ${w === 'someday' ? 'selected' : ''}>Un jour</option>
        <option value="date" ${w === 'date' ? 'selected' : ''}>Date…</option>
      </select>
      <input type="date" id="d-date" value="${t.start_date || ''}" ${w === 'date' ? '' : 'hidden'}></div></div>
    <div class="d-field"><label>Échéance</label><input type="date" id="d-deadline" value="${t.deadline || ''}"></div>
    <div class="d-field"><label>Rappel</label><input type="time" id="d-reminder" value="${t.reminder || ''}"></div>
    <div class="d-field"><label>Priorité</label><div class="seg" id="d-prio">${['Aucune', 'Basse', 'Moyenne', 'Haute'].map((l, i) => `<button data-p="${i}" class="${t.priority === i ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="d-field"><label>Mission</label><select id="d-project">${projOpts.join('')}</select></div>
    ${t.project_id && proj?.headings?.length ? `<div class="d-field"><label>Section</label><select id="d-heading"><option value="">— Aucune —</option>${proj.headings.map((h) => `<option value="${h.id}" ${h.id === t.heading_id ? 'selected' : ''}>${esc(h.title)}</option>`).join('')}</select></div>` : ''}
    ${!t.project_id ? `<div class="d-field"><label>Projet</label><select id="d-area"><option value="">— Aucune —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === t.area_id ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select></div>` : ''}
    <div class="d-field"><label>Tags</label><input id="d-tags" list="tag-list" value="${esc(t.tags.join(', '))}" placeholder="séparés par des virgules"><datalist id="tag-list">${state.tags.map((x) => `<option value="${esc(x.title)}">`).join('')}</datalist></div>
    <div class="d-field"><label>Répétition</label><div class="d-row">
      <select id="d-repeat-unit"><option value="">Aucune</option>${[['day', 'jour(s)'], ['week', 'semaine(s)'], ['month', 'mois'], ['year', 'an(s)']].map(([u, l]) => `<option value="${u}" ${rep.unit === u ? 'selected' : ''}>tous les … ${l}</option>`).join('')}</select>
      <input type="number" id="d-repeat-every" min="1" value="${rep.every}" style="width:64px" ${rep.unit ? '' : 'hidden'}></div></div>

    <div class="d-section-title">Checklist</div>
    <div id="d-checklist">${t.checklist.map((c) => `<div class="cl-item ${c.done ? 'done' : ''}" data-cl="${c.id}"><button class="check ${c.done ? 'done' : ''}" data-cl-check style="width:15px;height:15px"></button><input type="text" value="${esc(c.title)}" data-cl-title><button class="icon-btn" data-cl-del>${icon('x', 12, 'currentColor')}</button></div>`).join('')}</div>
    <input class="cl-add" id="d-cl-add" placeholder="+ Ajouter un élément">

    <div class="d-section-title">Temps passé</div>
    <div class="d-time"><span class="spent">${duration(t.time_spent_seconds)}</span>
      <button class="btn small" id="d-timer">${icon(t.timer_running ? 'stop' : 'play', 12, 'currentColor')} ${t.timer_running ? 'Arrêter' : 'Démarrer'}</button>
      ${t.timer_running ? '' : `<button class="btn small" id="d-focus">${icon('focus', 12, 'currentColor')} Focus ${state.settings?.focus_minutes || 25} min</button>`}
      <input type="number" min="1" id="d-log-min" placeholder="min"><button class="btn small" id="d-log">+ Ajouter</button></div>

    <div class="d-actions">
      ${t.trashed
        ? `<button class="btn" id="d-restore">Restaurer</button><button class="btn danger" id="d-delete">Supprimer définitivement</button>`
        : `${t.status === 'open' ? '<button class="btn primary" id="d-complete">Terminer</button><button class="btn" id="d-cancel">Annuler la tâche</button>' : '<button class="btn" id="d-reopen">Rouvrir</button>'}<button class="btn" id="d-duplicate">Dupliquer</button><button class="btn danger" id="d-trash">Corbeille</button>`}
    </div>
    <div class="d-created">Créée le ${t.created_at ? new Date(t.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}${t.completed_at ? ` · ${t.status === 'canceled' ? 'annulée' : 'terminée'} le ${new Date(t.completed_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}</div>`;

  const save = async (patch, { reload = true } = {}) => {
    try {
      const nt = await PATCH(`/api/tasks/${t.id}`, patch);
      if (reload) { await refresh(); if (state.selectedId === t.id) renderDetail(nt); }
    } catch (e) { fail(e); }
  };
  const title = $('#d-title');
  autoGrow(title);
  title.addEventListener('input', () => autoGrow(title));
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('change', () => title.value.trim() && save({ title: title.value }));
  $('#d-notes').addEventListener('change', (e) => save({ notes: e.target.value }, { reload: false }).then(refresh));
  $('#d-close').onclick = closeDetail;
  $('#d-check').onclick = () => toggleTask(t.id).then(() => openTask(t.id));
  $('#d-when').onchange = (e) => {
    if (e.target.value === 'date') { $('#d-date').hidden = false; $('#d-date').focus(); $('#d-date').showPicker?.(); return; }
    save({ when: e.target.value });
  };
  $('#d-date').onchange = (e) => e.target.value && save({ when: e.target.value });
  $('#d-deadline').onchange = (e) => save({ deadline: e.target.value || '' });
  $('#d-reminder').onchange = (e) => save({ reminder: e.target.value || '', ...(e.target.value && !t.start_date ? { when: 'today' } : {}) });
  for (const b of $$('#d-prio button')) b.onclick = () => save({ priority: Number(b.dataset.p) });
  $('#d-project').onchange = (e) => save({ project_id: e.target.value || '' });
  $('#d-heading')?.addEventListener('change', (e) => save({ heading_id: e.target.value || '' }));
  $('#d-area')?.addEventListener('change', (e) => save({ area_id: e.target.value || '' }));
  $('#d-tags').onchange = (e) => save({ tags: e.target.value });
  const saveRepeat = () => {
    const unit = $('#d-repeat-unit').value;
    $('#d-repeat-every').hidden = !unit;
    save({ repeat: unit ? { unit, every: Number($('#d-repeat-every').value) || 1 } : '', ...(unit && !t.start_date ? { when: 'today' } : {}) });
  };
  $('#d-repeat-unit').onchange = saveRepeat;
  $('#d-repeat-every').onchange = saveRepeat;

  // Checklist
  const reloadDetail = async (p) => { const nt = await p; renderDetail(nt); refresh(); };
  for (const row of $$('#d-checklist .cl-item')) {
    const cid = row.dataset.cl;
    row.querySelector('[data-cl-check]').onclick = () => reloadDetail(PATCH(`/api/checklist/${cid}`, { done: !row.classList.contains('done') })).catch(fail);
    row.querySelector('[data-cl-del]').onclick = () => reloadDetail(DEL(`/api/checklist/${cid}`)).catch(fail);
    row.querySelector('[data-cl-title]').onchange = (e) => PATCH(`/api/checklist/${cid}`, { title: e.target.value }).catch(fail);
  }
  $('#d-cl-add').addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !e.target.value.trim()) return;
    try {
      const nt = await POST(`/api/tasks/${t.id}/checklist`, { title: e.target.value });
      renderDetail(nt);
      $('#d-cl-add').focus();
      refresh();
    } catch (err) { fail(err); }
  });

  // Temps
  $('#d-timer').onclick = async () => {
    if (t.timer_running) await POST('/api/timer/stop').catch(fail);
    else await POST('/api/timer/start', { task_id: t.id }).catch(fail);
    await refresh();
    openTask(t.id);
  };
  $('#d-focus')?.addEventListener('click', async () => {
    await POST('/api/focus/start', { task_id: t.id }).catch(fail);
    toast(`Session focus lancée : ${state.settings?.focus_minutes || 25} min. Une notification te dira quand faire une pause.`);
    await refresh();
    openTask(t.id);
  });
  $('#d-adopt')?.addEventListener('click', async () => {
    const nt = await POST(`/api/tasks/${t.id}/adopt`).catch(fail);
    if (nt) { renderDetail(nt); refresh(); }
  });
  $('#d-log').onclick = async () => {
    const m = Number($('#d-log-min').value);
    if (!m) return;
    await POST('/api/time', { task_id: t.id, minutes: m }).catch(fail);
    toast(`${m} min ajoutées`);
    await refresh();
    openTask(t.id);
  };

  // Actions
  const act = (path, msg) => async () => { try { await POST(path); if (msg) toast(msg); closeDetail(); refresh(); } catch (e) { fail(e); } };
  $('#d-complete') && ($('#d-complete').onclick = () => toggleTask(t.id).then(closeDetail));
  $('#d-cancel') && ($('#d-cancel').onclick = act(`/api/tasks/${t.id}/cancel`, 'Tâche annulée'));
  $('#d-reopen') && ($('#d-reopen').onclick = act(`/api/tasks/${t.id}/reopen`));
  $('#d-restore') && ($('#d-restore').onclick = act(`/api/tasks/${t.id}/restore`, 'Tâche restaurée'));
  $('#d-trash') && ($('#d-trash').onclick = async () => {
    try {
      await POST(`/api/tasks/${t.id}/trash`);
      closeDetail();
      refresh();
      toast('Tâche mise à la corbeille', { label: 'Annuler', run: () => POST(`/api/tasks/${t.id}/restore`).then(refresh) });
    } catch (e) { fail(e); }
  });
  $('#d-delete') && ($('#d-delete').onclick = async () => { await DEL(`/api/tasks/${t.id}`).catch(fail); closeDetail(); refresh(); });
  $('#d-duplicate') && ($('#d-duplicate').onclick = async () => {
    const copy = await POST('/api/tasks', {
      title: `${t.title} (copie)`, notes: t.notes, project_id: t.project_id || undefined, area_id: t.area_id || undefined, heading_id: t.heading_id || undefined,
      when: whenValue(t) === 'date' ? t.start_date : whenValue(t), deadline: t.deadline || undefined, priority: t.priority, tags: t.tags, checklist: t.checklist.map((c) => c.title),
    }).catch(fail);
    await refresh();
    if (copy) openTask(copy.id);
  });
}

// ---------- Saisie rapide ----------
// « Appeler Marie #travail !! @demain » → titre + tags + priorité + quand
function parseQuick(text) {
  const out = { tags: [] };
  let s = ` ${text} `;
  s = s.replace(/\s#([^\s#!@]+)/g, (_, tag) => { out.tags.push(tag); return ' '; });
  s = s.replace(/\s(!{1,3})(?=\s)/g, (_, b) => { out.priority = b.length; return ' '; });
  s = s.replace(/\s@([^\s]+)/g, (_, w) => {
    const map = { 'ce-soir': 'evening', soir: 'evening', 'un-jour': 'someday', aujourdhui: 'today', "aujourd'hui": 'today', auj: 'today' };
    out.when = map[w.toLowerCase()] || w;
    return ' ';
  });
  out.title = s.replace(/\s+/g, ' ').trim();
  if (!out.tags.length) delete out.tags;
  return out;
}

$('#quick-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#quick-add-input');
  const raw = input.value.trim();
  if (!raw) return;
  const body = parseQuick(raw);
  if (!body.title) return;
  const v = state.view;
  if (!body.when) {
    if (v.type === 'today') body.when = 'today';
    else if (v.type === 'upcoming') body.when = 'tomorrow';
    else if (v.type === 'someday') body.when = 'someday';
    else if (v.type === 'anytime') body.when = 'anytime';
  }
  if (v.type === 'project') body.project_id = v.id;
  if (v.type === 'area') body.area_id = v.id;
  if (v.type === 'tag') body.tags = [...(body.tags || []), v.name];
  try {
    await POST('/api/tasks', body);
    input.value = '';
    refresh();
  } catch (err) { fail(err); }
});

// ---------- Actions d'en-tête ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act], [data-range], [data-heading-rename], [data-heading-delete]');
  if (!b) return;
  const p = state.project;
  try {
    if (b.dataset.range) { state.timeRange = b.dataset.range; return renderTime(); }
    if (b.dataset.headingRename) {
      const h = p.headings.find((x) => x.id === b.dataset.headingRename);
      const title = await prompt('Renommer la section', h.title);
      if (title) { await PATCH(`/api/headings/${h.id}`, { title }); refresh(); }
      return;
    }
    if (b.dataset.headingDelete) {
      if (await confirmBox('Supprimer cette section ? Ses tâches restent dans le projet.')) { await DEL(`/api/headings/${b.dataset.headingDelete}`); refresh(); }
      return;
    }
    switch (b.dataset.act) {
      case 'empty-trash':
        if (await confirmBox('Supprimer définitivement tout le contenu de la corbeille ?')) { await POST('/api/trash/empty'); refresh(); }
        break;
      case 'add-heading': {
        const title = await prompt('Nouvelle section');
        if (title) { await POST(`/api/projects/${p.id}/headings`, { title }); refresh(); }
        break;
      }
      case 'complete-project':
        if (!p.open_tasks || (await confirmBox(`Terminer « ${p.title} » ? Les ${p.open_tasks} tâche(s) restante(s) seront marquées comme terminées.`))) {
          await POST(`/api/projects/${p.id}/complete`);
          toast('Mission terminée 🎉');
          refresh();
        }
        break;
      case 'reopen-project':
        await POST(`/api/projects/${p.id}/reopen`);
        refresh();
        break;
      case 'project-timer':
        if (state.timer && state.timer.project_id === p.id && !state.timer.task_id) { await POST('/api/timer/stop'); refresh(); }
        else startTimer({ project_id: p.id });
        break;
      case 'project-menu':
        return projectMenu(p);
      case 'toggle-done':
        state.showCompleted = !state.showCompleted;
        renderProject();
        break;
      case 'new-project-in-area':
        return newProject(state.view.id);
      case 'delete-area':
        if (await confirmBox('Supprimer ce projet ? Ses missions et tâches sont conservées, sans projet.')) { await DEL(`/api/areas/${state.view.id}`); go({ type: 'today' }); }
        break;
      case 'optimize-inbox':
        return openOptimizer({ scope: 'inbox' }, 'À classer');
      case 'optimize-area':
        return openOptimizer({ area: state.view.id }, titleOf(state.view));
      case 'optimize-project':
        return openOptimizer({ project: state.view.id }, titleOf(state.view));
      case 'copy-summary':
        await navigator.clipboard.writeText(state.summaryText || '');
        toast('Résumé copié');
        break;
    }
  } catch (err) { fail(err); }
});

async function projectMenu(p) {
  const areaOpts = `<option value="">— Aucun projet —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === p.area_id ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}`;
  const res = await modal(`<h3>Mission</h3>
    <label class="reasons">Projet</label><select name="area_id">${areaOpts}</select>
    <label class="reasons">Quand</label><select name="when"><option value="anytime" ${p.start === 'anytime' && !p.start_date ? 'selected' : ''}>À tout moment</option><option value="someday" ${p.start === 'someday' ? 'selected' : ''}>Un jour</option><option value="date" ${p.start_date ? 'selected' : ''}>À partir d’une date</option></select>
    <input type="date" name="start_date" value="${p.start_date || ''}">
    <label class="reasons">Échéance</label><input type="date" name="deadline" value="${p.deadline || ''}">
    <div class="modal-actions" style="justify-content:space-between"><span><button type="button" class="btn danger" data-modal="trash">Corbeille</button> <button type="button" class="btn" data-modal="cancel-project">Annuler la mission</button></span><span><button type="button" class="btn" data-modal="close">Fermer</button><button class="btn primary">Enregistrer</button></span></div>`);
  if (!res) return;
  if (res.action === 'trash') { await POST(`/api/projects/${p.id}/trash`); go({ type: 'today' }); return; }
  if (res.action === 'cancel-project') { await POST(`/api/projects/${p.id}/cancel`); refresh(); return; }
  const f = res.data;
  await PATCH(`/api/projects/${p.id}`, { area_id: f.area_id, when: f.when === 'date' ? f.start_date || 'anytime' : f.when, deadline: f.deadline || '' });
  refresh();
}

// ---------- Modales ----------
function modal(inner) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.hidden = false;
    m.innerHTML = `<form class="modal-box">${inner}</form>`;
    const form = $('form', m);
    const done = (v) => { m.hidden = true; m.innerHTML = ''; resolve(v); };
    form.addEventListener('submit', (e) => { e.preventDefault(); done({ data: Object.fromEntries(new FormData(form)) }); });
    for (const b of $$('[data-modal]', m)) b.onclick = () => done(b.dataset.modal === 'close' ? null : { action: b.dataset.modal });
    m.onclick = (e) => { if (e.target === m) done(null); };
    m.onkeydown = (e) => { if (e.key === 'Escape') done(null); };
    setTimeout(() => $('input, select', form)?.focus(), 10);
  });
}
async function prompt(title, value = '') {
  const r = await modal(`<h3>${esc(title)}</h3><input name="v" value="${esc(value)}" required><div class="modal-actions"><button type="button" class="btn" data-modal="close">Annuler</button><button class="btn primary">OK</button></div>`);
  return r?.data?.v?.trim() || null;
}
async function confirmBox(text) {
  const r = await modal(`<p style="margin-top:0">${esc(text)}</p><div class="modal-actions"><button type="button" class="btn" data-modal="close">Annuler</button><button class="btn primary">Confirmer</button></div>`);
  return !!r;
}

async function newProject(areaId) {
  const r = await modal(`<h3>Nouvelle mission</h3><input name="title" placeholder="Nom de la mission (ex. Lancement du site)" required>
    <select name="area_id"><option value="">— Sans projet —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === areaId ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select>
    <div class="modal-actions"><button type="button" class="btn" data-modal="close">Annuler</button><button class="btn primary">Créer</button></div>`);
  if (!r?.data?.title) return;
  try {
    const p = await POST('/api/projects', { title: r.data.title, area_id: r.data.area_id || undefined });
    go({ type: 'project', id: p.id });
  } catch (e) { fail(e); }
}
$('#new-project').onclick = () => newProject();
$('#new-area').onclick = async () => {
  const title = await prompt('Nouveau projet (un client, un bien, une activité, l’administratif…)');
  if (!title) return;
  try {
    const a = await POST('/api/areas', { title });
    go({ type: 'area', id: a.id });
  } catch (e) { fail(e); }
};

// ---------- Recherche rapide ----------
let palItems = [];
let palIndex = 0;
function openPalette() {
  $('#palette').hidden = false;
  $('#palette-input').value = '';
  renderPalette('');
  $('#palette-input').focus();
}
function closePalette() { $('#palette').hidden = true; }
let palTimer;
$('#palette-input').addEventListener('input', (e) => {
  clearTimeout(palTimer);
  palTimer = setTimeout(() => renderPalette(e.target.value), 120);
});
async function renderPalette(q) {
  const box = $('#palette-results');
  palItems = [];
  let html = '';
  const add = (groupTitle, items) => {
    if (!items.length) return;
    html += `<div class="pal-group">${groupTitle}</div>`;
    for (const it of items) {
      html += `<div class="pal-item ${it.cls || ''}" data-pal="${palItems.length}">${it.icon}<span>${esc(it.label)}</span>${it.sub ? `<span class="sub">${esc(it.sub)}</span>` : ''}</div>`;
      palItems.push(it);
    }
  };
  const nq = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const views = Object.entries(VIEWS).filter(([, v]) => !nq || v.title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(nq));
  add('Aller à', views.map(([k, v]) => ({ icon: icon(v.icon), label: v.title, run: () => go({ type: k }) })));
  if (nq) {
    try {
      const r = await GET(`/api/search?q=${encodeURIComponent(q)}`);
      add('Projets', r.areas.map((a) => ({ icon: areaDot(a), label: a.title, run: () => go({ type: 'area', id: a.id }) })));
      add('Missions', r.projects.map((p) => ({ icon: ring(p.progress), label: p.title, sub: p.area_title || '', run: () => go({ type: 'project', id: p.id }) })));
      add('Tags', r.tags.map((t) => ({ icon: icon('tag'), label: t.title, run: () => go({ type: 'tag', name: t.title }) })));
      add('Tâches', r.tasks.map((t) => ({ icon: `<span class="check ${t.status === 'completed' ? 'done' : ''}" style="width:14px;height:14px"></span>`, label: t.title, sub: t.project_title || t.area_title || (t.start === 'inbox' ? 'À classer' : ''), cls: t.status !== 'open' ? 'is-done' : '', run: () => revealTask(t) })));
      if (!r.tasks.length && !r.projects.length) add('Créer', [{ icon: icon('plus', 16, 'var(--accent)'), label: `Nouvelle tâche « ${q} » dans À classer`, run: () => POST('/api/tasks', parseQuick(q)).then(() => { toast('Ajoutée à À classer'); refresh(); }) }]);
    } catch (e) { fail(e); }
  }
  box.innerHTML = html || '<div class="empty" style="padding:20px">Aucun résultat</div>';
  palIndex = palItems.length && nq ? Math.min(views.length, palItems.length - 1) : 0;
  highlightPal();
  for (const el of $$('[data-pal]', box)) el.onclick = () => runPal(Number(el.dataset.pal));
}
function highlightPal() {
  $$('.pal-item').forEach((el) => el.classList.toggle('active', Number(el.dataset.pal) === palIndex));
  $(`.pal-item[data-pal="${palIndex}"]`)?.scrollIntoView({ block: 'nearest' });
}
function runPal(i) {
  const it = palItems[i];
  closePalette();
  it?.run();
}
async function revealTask(t) {
  let view;
  if (t.trashed) view = { type: 'trash' };
  else if (t.status !== 'open') view = { type: 'logbook' };
  else if (t.project_id) view = { type: 'project', id: t.project_id };
  else if (t.start === 'inbox') view = { type: 'inbox' };
  else if (t.area_id) view = { type: 'area', id: t.area_id };
  else if (t.start === 'someday') view = { type: 'someday' };
  else view = { type: 'anytime' };
  if (viewToHash(view) !== location.hash) {
    location.hash = viewToHash(view);
    await new Promise((r) => setTimeout(r, 250));
  }
  openTask(t.id);
  $(`.task[data-id="${t.id}"]`)?.scrollIntoView({ block: 'center' });
}
$('#palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { palIndex = Math.min(palIndex + 1, palItems.length - 1); highlightPal(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { palIndex = Math.max(palIndex - 1, 0); highlightPal(); e.preventDefault(); }
  if (e.key === 'Enter') { runPal(palIndex); e.preventDefault(); }
});
$('#palette').addEventListener('click', (e) => { if (e.target.id === 'palette') closePalette(); });
$('#open-search').innerHTML = icon('search', 16, 'currentColor');
$('#open-search').onclick = openPalette;
$('#menu-btn').innerHTML = icon('menu', 18, 'currentColor');
$('#menu-btn').onclick = () => document.body.classList.toggle('nav-open');

// ---------- Clavier ----------
// Raccourcis repris de Things quand le navigateur les laisse passer (⌘K terminer, ⌘T aujourd'hui, ⌘E ce soir,
// ⌘R à tout moment, ⌘O un jour, ⌘1…⌘6 pour les listes) + équivalents à une touche, toujours disponibles.
const LIST_KEYS = ['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook'];
async function moveSelected(when, label) {
  const id = state.selectedId;
  if (!id) return;
  await PATCH(`/api/tasks/${id}`, { when }).catch(fail);
  toast(label);
  refresh();
}
document.addEventListener('keydown', (e) => {
  const typing = e.target.closest('input, textarea, select, [contenteditable]');
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (!$('#modal').hidden) return;
  if (mod && k === 'k') { e.preventDefault(); if (state.selectedId && !typing) toggleTask(state.selectedId).then(closeDetail); else openPalette(); return; }
  if (mod && k === 'f') { e.preventDefault(); openPalette(); return; }
  if (e.key === 'Escape') {
    if (!$('#palette').hidden) return closePalette();
    if (!$('#detail').hidden) return closeDetail();
    document.body.classList.remove('nav-open');
  }
  if (mod && e.key === 'Enter' && state.selectedId) { e.preventDefault(); toggleTask(state.selectedId).then(closeDetail); return; }
  if ((mod || e.altKey) && /^[1-6]$/.test(e.key)) { e.preventDefault(); go({ type: LIST_KEYS[Number(e.key) - 1] }); return; }
  if (mod && e.shiftKey && k === 'd') { e.preventDefault(); openDictation(); return; }
  if (mod && e.shiftKey && k === 'i') { e.preventDefault(); openCommand(); return; }
  if (state.selectedId && !typing && mod && ['t', 'e', 'r', 'o'].includes(k)) {
    e.preventDefault();
    return moveSelected({ t: 'today', e: 'evening', r: 'anytime', o: 'someday' }[k], { t: "→ Aujourd'hui", e: '→ Ce soir', r: '→ À tout moment', o: '→ Un jour' }[k]);
  }
  if (typing || mod || e.altKey) return;
  if (state.selectedId && ['t', 'e', 'r', 'o'].includes(k)) return moveSelected({ t: 'today', e: 'evening', r: 'anytime', o: 'someday' }[k], { t: "→ Aujourd'hui", e: '→ Ce soir', r: '→ À tout moment', o: '→ Un jour' }[k]);
  if (state.selectedId && k === 'f') { e.preventDefault(); return POST('/api/focus/start', { task_id: state.selectedId }).then(refresh, fail); }
  if ((k === 'n' || e.key === ' ') && !$('#quick-add').hidden) { e.preventDefault(); $('#quick-add-input').focus(); }
  if (k === 'd') { e.preventDefault(); openDictation(); }
  if (k === 'i') { e.preventDefault(); openCommand(); }
  if (e.key === '/') { e.preventDefault(); openPalette(); }
});

// ---------- Notifications (envoyées par le serveur : rappels, priorités, pauses, focus, bilan) ----------
let lastNotif = null;
async function checkNotifications() {
  try {
    const list = await GET(`/api/notifications?since=${lastNotif ?? 0}&limit=20`);
    if (lastNotif === null) { lastNotif = list[0]?.id || 0; return; } // au démarrage : pas de rafale d'anciennes notifications
    for (const n of list.reverse()) {
      lastNotif = Math.max(lastNotif, n.id);
      const action = n.task_id ? { label: 'Ouvrir', run: () => GET(`/api/tasks/${n.task_id}`).then(revealTask, fail) } : n.kind === 'report' ? { label: 'Voir', run: () => go({ type: 'report' }) } : null;
      toast(`${n.title}${n.body ? ` — ${n.body}` : ''}`, action);
      if (['focus', 'reminder'].includes(n.kind)) refresh();
    }
  } catch {}
}
setInterval(checkNotifications, 20000);

// Rafraîchit quand on revient sur l'onglet (ex. après des changements faits par Claude via MCP).
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden && !document.activeElement?.closest('input, textarea, [contenteditable]')) loadSidebar().catch(() => {}); }, 60000);

GET('/api/settings').then((st) => { state.settings = st; }).catch(() => {});
route();
checkNotifications();

// =====================================================================
// v2 : IA locale, dictée, rapport, matrice, réglages
// =====================================================================

const AI_SOURCES = { dictee: 'dictée', commande: 'IA', pilote: 'pilote IA', agent: 'agent IA', suggestion: 'IA', claude: 'Claude', briefing: 'briefing IA' };
const AI_FROM = { dictee: 'depuis une dictée', commande: 'sur ta demande', pilote: 'par le pilote automatique', agent: 'par l’agent d’optimisation', suggestion: 'par une suggestion du briefing', claude: 'par Claude', briefing: 'par le briefing' };
// Exemples construits avec les vrais projets de l'utilisateur (aucun nom codé en dur).
const exampleArea = (i) => state.areas?.[i]?.title || state.areas?.[0]?.title || ['Travail', 'Maison'][i] || 'Travail';
const aiRecent = (t) => !!t.ai_touched_at && Date.now() - Date.parse(t.ai_touched_at) < 48 * 3600 * 1000;
function areaDot(a) {
  return `<span class="area-dot" style="background:${esc(a?.color || 'var(--faint)')}"></span>`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Suit un travail d'IA côté serveur jusqu'à la fin, en signalant la progression.
async function followJob(job, onProgress) {
  let j = job;
  while (j.status === 'running') {
    onProgress?.(j);
    await sleep(900);
    j = await GET(`/api/ai/jobs/${j.id}`);
  }
  if (j.status === 'error') throw new Error(j.error);
  return j.result;
}
function aiProgressText(j) {
  if (!j) return 'L’IA réfléchit…';
  if (j.phase === 'en attente') return 'L’IA termine une autre demande…';
  if (!j.tokens) return 'L’IA lit tes tâches…';
  return `L’IA écrit… ${j.tokens} mots`;
}

// ---------- Briefing IA (en haut d'Aujourd'hui) ----------
let briefTimer = null;
async function loadBriefing() {
  clearTimeout(briefTimer);
  try {
    const d = await GET('/api/ai/today');
    state.aiToday = d;
    const evening = new Date().getHours() >= 17;
    const report = evening && d.evening ? d.evening : d.morning;
    const wasRunning = state.briefRunning;
    state.briefRunning = report?.status === 'running';
    state.briefHtml = briefCard(report, d, evening);
    // Le pilote vient de ranger la journée : on recharge la liste pour montrer les tâches déplacées.
    if (wasRunning && !state.briefRunning && (report?.applied || []).length) return refresh();
    const box = $('#ai-brief');
    if (box && state.view.type === 'today') {
      box.innerHTML = state.briefHtml;
      bindBrief(report);
    }
    if (report?.status === 'running' && state.view.type === 'today') briefTimer = setTimeout(loadBriefing, 2500);
  } catch {}
}

function briefCard(r, d, evening) {
  const collapsed = (() => { try { return localStorage.getItem(`ordo-brief-closed-${todayIso()}-${r?.id}`) === '1'; } catch { return false; } })();
  const quote = d.quote;
  const quoteHtml = quote ? `<blockquote class="quote">« ${esc(quote.text)} »<br><span>— ${esc(quote.author)}${quote.source ? `, <em>${esc(quote.source)}</em>` : ''}</span></blockquote>` : '';
  const eveningBtn = `<button class="btn small ai-btn" data-brief="evening">${icon('moon', 12, 'currentColor')} ${d.evening ? 'Refaire le bilan du soir' : 'Bilan du soir + demain'}</button>`;
  if (!r) {
    return `<div class="ai-card brief"><div class="brief-head">${icon('sparkle', 16, 'currentColor')}<b>Ton briefing</b><span class="reasons">L’IA prépare un briefing chaque matin à partir de ${esc(state.settings?.ai_morning_time || '08:00')}.</span><span class="spacer"></span><button class="btn small ai-btn" data-brief="morning">Préparer maintenant</button>${eveningBtn}</div>${quoteHtml}</div>`;
  }
  if (r.status === 'running') {
    return `<div class="ai-card brief running"><div class="brief-head">${icon('sparkle', 16, 'currentColor')}<b>${r.kind === 'evening' ? 'Bilan du soir' : 'Briefing du matin'}</b><span class="reasons shimmer">${esc(r.progress ? aiProgressText(r.progress) : 'L’IA prépare ta journée en arrière-plan… tu peux continuer à travailler.')}</span></div>${quoteHtml}</div>`;
  }
  const applied = r.applied || [];
  const sugg = (r.suggestions || []).map((s, i) => ({ ...s, i })).filter((s) => !s.applied);
  return `<div class="ai-card brief ${collapsed ? 'collapsed' : ''}">
    <div class="brief-head">${icon('sparkle', 16, 'currentColor')}<b>${r.kind === 'evening' ? 'Bilan du soir' : 'Briefing du matin'}</b>
      <span class="reasons">${r.status === 'fallback' ? 'calculé par Ordo (IA indisponible)' : `par ${esc(r.model || 'l’IA')}${r.data?.meta?.duration_ms ? ` · ${Math.round(r.data.meta.duration_ms / 1000)} s` : ''}`}</span>
      <span class="spacer"></span>
      <button class="icon-btn" data-brief="refresh" title="Régénérer">${icon('repeat', 14, 'currentColor')}</button>
      <button class="icon-btn" data-brief="toggle" title="Replier">${collapsed ? '▾' : '▴'}</button>
    </div>
    <div class="brief-body">
      <div class="summary ai-text-block">${markdown(r.content || '')}</div>
      ${applied.length ? `<div class="brief-applied"><div class="reasons">${icon('bolt', 12, 'currentColor')} Le pilote IA a rangé ta journée :</div><ul>${applied.map((a) => `<li>${esc(a.label)} <span class="reasons">· ${esc(a.title)}</span></li>`).join('')}</ul><button class="btn small" data-brief="undo">${icon('undo', 12, 'currentColor')} Tout annuler</button></div>` : ''}
      ${sugg.length ? `<div class="brief-sugg"><div class="reasons">Suggestions (un clic pour appliquer) :</div>${sugg.map((s) => `<button class="chip ai-chip" data-sugg="${s.i}" title="${esc(s.reason)}">${icon('sparkle', 11, 'currentColor')} ${esc(s.label)} · ${esc(s.title)}</button>`).join('')}</div>` : ''}
      <div class="brief-actions">${eveningBtn}</div>
    </div>
  </div>`;
}

function bindBrief(r) {
  for (const b of $$('[data-brief]')) {
    b.onclick = async () => {
      const a = b.dataset.brief;
      try {
        if (a === 'toggle') {
          try { localStorage.setItem(`ordo-brief-closed-${todayIso()}-${r?.id}`, b.textContent === '▴' ? '1' : '0'); } catch {}
          return loadBriefing();
        }
        if (a === 'undo') {
          const res = await POST('/api/ai/undo', { batch: r.batch });
          toast(`${res.undone} changement(s) annulé(s)`);
          await POST(`/api/ai/report`, { kind: r.kind, force: false }).catch(() => {});
          return refresh();
        }
        const kind = a === 'refresh' ? r?.kind || 'morning' : a;
        await POST('/api/ai/report', { kind, force: true });
        toast(kind === 'evening' ? 'Bilan du soir en préparation…' : 'Briefing en préparation…');
        loadBriefing();
      } catch (e) { fail(e); }
    };
  }
  for (const b of $$('[data-sugg]')) {
    b.onclick = async () => {
      try {
        await POST(`/api/ai/reports/${r.id}/apply`, { index: Number(b.dataset.sugg) });
        toast('Appliqué ✦');
        refresh();
      } catch (e) { fail(e); }
    };
  }
}

// ---------- Accueil : créer ses projets en un clic ----------
function onboardingCard() {
  if (state.areas.length || state.projects.length) return '';
  let dismissed = false;
  try { dismissed = localStorage.getItem('ordo-onboarding-done') === '1'; } catch {}
  if (dismissed) return '';
  const ideas = (state.settings?.starter_projects?.length ? state.settings.starter_projects : ['Travail', 'Maison', 'Administratif', 'Perso']).slice(0, 8);
  return `<div class="card onboarding"><h3>Bienvenue dans Ordo 👋</h3>
    <p>Range ton travail en <b>projets</b> (un client, un bien, un domaine) qui contiennent des <b>missions</b>, elles-mêmes faites de tâches. Clique pour créer tes projets :</p>
    <div class="chips">${ideas.map((t) => `<button class="chip" data-seed="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>
    <p>Ou récupère tout depuis Things : <a href="#/settings">Réglages → Importer</a>. Ensuite, dicte tes tâches avec 🎙️ en bas de l’écran.</p>
    <button class="ghost-btn" data-seed-close>Plus tard</button></div>`;
}
function bindOnboarding() {
  for (const b of $$('[data-seed]')) {
    b.onclick = async () => {
      await POST('/api/areas', { title: b.dataset.seed }).catch(fail);
      b.disabled = true;
      b.textContent = `✓ ${b.dataset.seed}`;
      loadSidebar();
    };
  }
  const c = $('[data-seed-close]');
  if (c) c.onclick = () => { try { localStorage.setItem('ordo-onboarding-done', '1'); } catch {} refresh(); };
}

// ---------- Barre d'outils du bas (comme Things : +, et nos outils) ----------
$('#bottom-bar').innerHTML = `
  <button class="bb-btn" id="bb-new" title="Nouvelle tâche (N)">${icon('plus', 18, 'currentColor')}</button>
  <button class="bb-btn" id="bb-mic" title="Dicter des tâches (D)">${icon('mic', 18, 'currentColor')}</button>
  <button class="bb-btn ai-btn" id="bb-ai" title="Demander à l’IA (I)">${icon('sparkle', 16, 'currentColor')}<span>Demander à l’IA</span></button>
  <button class="bb-btn" id="bb-focus" title="Session focus">${icon('focus', 18, 'currentColor')}</button>`;
$('#bb-new').onclick = () => {
  if ($('#quick-add').hidden) go({ type: 'inbox' });
  setTimeout(() => $('#quick-add-input').focus(), 50);
};
$('#bb-mic').onclick = () => openDictation();
$('#bb-ai').onclick = () => openCommand();
$('#bb-focus').onclick = async () => {
  if (state.timer) return toast('Un minuteur tourne déjà');
  const id = state.selectedId;
  const v = state.view;
  const body = id ? { task_id: id } : v.type === 'project' ? { project_id: v.id } : v.type === 'area' ? { area_id: v.id } : {};
  await POST('/api/focus/start', body).catch(fail);
  toast(`Focus ${state.settings?.focus_minutes || 25} min : coupe les distractions. Je te préviens pour la pause.`);
  refresh();
};

// ---------- Grand panneau (dictée, commande, agent) ----------
function sheet(html, { wide = false, onClose } = {}) {
  const m = $('#modal');
  m.hidden = false;
  m.innerHTML = `<div class="modal-box sheet ${wide ? 'wide' : ''}">${html}</div>`;
  const close = () => { m.hidden = true; m.innerHTML = ''; onClose?.(); };
  m.onclick = (e) => { if (e.target === m) close(); };
  m.onkeydown = (e) => { if (e.key === 'Escape') close(); };
  return { box: $('.modal-box', m), close };
}

// ---------- Dictée ----------
// Enregistre en WAV 16 kHz mono (format attendu par Whisper), sans dépendance.
async function recordWav() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let level = 0;
  proc.onaudioprocess = (e) => {
    const d = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(d));
    let sum = 0;
    for (let i = 0; i < d.length; i += 16) sum += d[i] * d[i];
    level = Math.sqrt(sum / (d.length / 16));
  };
  src.connect(proc);
  proc.connect(ctx.destination);
  return {
    level: () => level,
    async stop() {
      proc.disconnect();
      src.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      const rate = ctx.sampleRate;
      await ctx.close();
      const len = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(len);
      let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      // Rééchantillonnage simple vers 16 kHz.
      const ratio = rate / 16000;
      const out = new Int16Array(Math.floor(len / ratio));
      for (let i = 0; i < out.length; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(len, Math.floor((i + 1) * ratio));
        let acc = 0;
        for (let j = start; j < end; j++) acc += all[j];
        const v = Math.max(-1, Math.min(1, acc / Math.max(1, end - start)));
        out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      const buf = new ArrayBuffer(44 + out.length * 2);
      const dv = new DataView(buf);
      const w = (off, str) => [...str].forEach((ch, i) => dv.setUint8(off + i, ch.charCodeAt(0)));
      w(0, 'RIFF'); dv.setUint32(4, 36 + out.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 16000, true);
      dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, out.length * 2, true);
      new Int16Array(buf, 44).set(out);
      return { blob: new Blob([buf], { type: 'audio/wav' }), seconds: out.length / 16000 };
    },
  };
}

function dictationContext() {
  const v = state.view;
  if (v.type === 'area') return { default_area: state.areas.find((a) => a.id === v.id)?.title };
  if (v.type === 'project') return { default_project: v.id, default_area: state.project?.area_title };
  return {};
}

async function openDictation(initialText = '') {
  const ctx = dictationContext();
  const { box, close } = sheet(`
    <div class="sheet-head">${icon('mic', 18, 'var(--accent)')}<h3>Dicter des tâches</h3><span class="spacer"></span><button class="icon-btn" data-x>${icon('x', 16, 'currentColor')}</button></div>
    <p class="reasons">Parle naturellement : « Dans ${esc(exampleArea(0))} je dois faire une publication LinkedIn et voir avec Alex les cartes de visite… ». L’IA découpe en tâches et les range dans le bon projet.${ctx.default_area ? ` Par défaut : <b>${esc(ctx.default_area)}</b>.` : ''}</p>
    <div class="mic-zone"><button class="mic-btn" id="mic-btn" title="Enregistrer">${icon('mic', 28, '#fff')}</button><div class="mic-level"><span id="mic-bar"></span></div><span id="mic-status" class="reasons">Clique pour parler</span></div>
    <textarea id="dict-text" rows="3" placeholder="… ou tape / colle ton texte ici">${esc(initialText)}</textarea>
    <div class="row-end"><button class="btn ai-btn" id="dict-parse">${icon('sparkle', 13, 'currentColor')} Transformer en tâches</button></div>
    <div id="dict-result"></div>`, { wide: true, onClose: () => rec && rec.stop().catch(() => {}) });
  $('[data-x]', box).onclick = close;
  let rec = null;
  let meter = null;
  const status = $('#mic-status', box);
  const micBtn = $('#mic-btn', box);
  const whisper = (await GET('/api/ai/status').catch(() => ({})))?.whisper;
  micBtn.onclick = async () => {
    try {
      if (!rec) {
        if (!whisper?.available && !(window.SpeechRecognition || window.webkitSpeechRecognition)) return toast('Transcription indisponible : tape le texte, l’IA s’occupe du reste.');
        if (!whisper?.available) return browserDictation(box, status, micBtn);
        rec = await recordWav();
        micBtn.classList.add('on');
        status.textContent = 'J’écoute… clique pour terminer';
        meter = setInterval(() => { const bar = $('#mic-bar', box); if (bar) bar.style.width = `${Math.min(100, rec.level() * 400)}%`; }, 80);
      } else {
        clearInterval(meter);
        micBtn.classList.remove('on');
        status.textContent = 'Transcription…';
        const { blob, seconds } = await rec.stop();
        rec = null;
        if (seconds < 0.6) { status.textContent = 'Trop court, réessaie'; return; }
        const res = await fetch('/api/voice/transcribe?lang=fr', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: blob });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        const ta = $('#dict-text', box);
        ta.value = `${ta.value ? `${ta.value} ` : ''}${data.text}`.trim();
        status.textContent = `Transcrit en ${(data.duration_ms / 1000).toFixed(1)} s`;
        if (data.text) parse();
      }
    } catch (e) {
      clearInterval(meter);
      micBtn.classList.remove('on');
      rec = null;
      status.textContent = e.name === 'NotAllowedError' ? 'Micro refusé : autorise-le pour localhost dans le navigateur' : e.message;
    }
  };
  const parse = async () => {
    const text = $('#dict-text', box).value.trim();
    if (!text) return;
    const out = $('#dict-result', box);
    try {
      const r = await POST('/api/voice/parse', { text, ...ctx });
      let tasks = r.quick;
      let mode = 'quick';
      renderDictTasks(out, tasks, mode, close);
      // L'IA affine en arrière-plan ; on remplace le découpage rapide dès qu'elle a fini (si rien n'a été validé).
      const result = await followJob(r.job, (j) => { const p = $('#dict-progress', out); if (p) p.textContent = aiProgressText(j); });
      if (!$('#dict-result', box) || out.dataset.locked) return;
      if (result.mode === 'ai' && result.tasks.length) renderDictTasks(out, result.tasks, 'ai', close);
      else { const p = $('#dict-progress', out); if (p) p.textContent = `IA indisponible (${result.error || '?'}) : découpage simple conservé.`; }
    } catch (e) { fail(e); }
  };
  $('#dict-parse', box).onclick = parse;
  if (initialText) parse();
}

function browserDictation(box, status, micBtn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const r = new SR();
  r.lang = 'fr-FR';
  r.interimResults = true;
  r.continuous = true;
  const ta = $('#dict-text', box);
  const base = ta.value;
  micBtn.classList.add('on');
  status.textContent = 'J’écoute (dictée du navigateur)… clique pour terminer';
  r.onresult = (e) => { ta.value = `${base} ${[...e.results].map((x) => x[0].transcript).join(' ')}`.trim(); };
  r.onend = () => { micBtn.classList.remove('on'); status.textContent = 'Terminé'; };
  micBtn.onclick = () => r.stop();
  r.start();
}

function renderDictTasks(out, tasks, mode, close) {
  out.dataset.mode = mode;
  const areaOpts = (sel) => `<option value="">À classer</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}`;
  const whenOpts = (w) => [['', 'Sans date'], ['today', "Aujourd'hui"], ['evening', 'Ce soir'], ['someday', 'Un jour']].concat(w && !['today', 'evening', 'someday'].includes(w) ? [[w, dayLabel(w)]] : []).map(([v, l]) => `<option value="${esc(v)}" ${v === (w || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  out.innerHTML = `
    <div class="dict-head">${mode === 'ai' ? `<span class="ai-pill">${icon('sparkle', 11, 'currentColor')} rangé par l’IA</span>` : `<span class="reasons" id="dict-progress">Découpage rapide… l’IA affine</span>`}</div>
    <div class="dict-list ${mode === 'ai' ? 'ai' : ''}">${tasks.map((t, i) => `
      <div class="dict-item" data-i="${i}">
        <span class="bullet">•</span>
        <div class="dict-main">
          <input class="dict-title" value="${esc(t.title)}">
          <div class="dict-meta">
            ${t.new_area ? `<span class="badge ai-badge">nouveau projet : ${esc(t.new_area)}</span>` : `<select class="dict-area">${areaOpts(t.area_id)}</select>`}
            ${t.project ? `<span class="badge">${esc(t.project)}</span>` : ''}
            <select class="dict-when">${whenOpts(t.when)}</select>
            ${t.deadline ? `<span class="badge deadline soon">${icon('flag', 11, 'currentColor')} ${esc(dayLabel(t.deadline))}</span>` : ''}
            ${t.priority ? `<span class="badge prio p${t.priority}">${'!'.repeat(t.priority)}</span>` : ''}
            ${t.checklist?.length ? `<span class="badge">${icon('checklist', 11, 'currentColor')} ${t.checklist.map(esc).join(', ')}</span>` : ''}
            ${t.notes ? `<span class="reasons">${esc(t.notes)}</span>` : ''}
          </div>
        </div>
        <button class="icon-btn" data-rm title="Retirer">${icon('x', 13, 'currentColor')}</button>
      </div>`).join('')}</div>
    <div class="row-end"><span class="reasons">Tu peux corriger avant d’ajouter.</span><button class="btn primary" id="dict-create">Ajouter ${tasks.length} tâche${tasks.length > 1 ? 's' : ''}</button></div>`;
  const list = tasks.map((t) => ({ ...t }));
  for (const row of $$('.dict-item', out)) {
    const t = list[Number(row.dataset.i)];
    $('.dict-title', row).oninput = (e) => { out.dataset.locked = '1'; t.title = e.target.value; };
    const sel = $('.dict-area', row);
    if (sel) sel.onchange = (e) => { out.dataset.locked = '1'; t.area_id = e.target.value || null; t.area = null; t.project_id = null; t.project = null; };
    $('.dict-when', row).onchange = (e) => { out.dataset.locked = '1'; t.when = e.target.value || null; };
    $('[data-rm]', row).onclick = () => { out.dataset.locked = '1'; t._removed = true; row.remove(); };
  }
  $('#dict-create', out).onclick = async () => {
    out.dataset.locked = '1';
    const keep = list.filter((t) => !t._removed && t.title.trim());
    try {
      const r = await POST('/api/voice/create', { tasks: keep, source: 'dictee' });
      close();
      toast(`${r.created.length} tâche(s) ajoutée(s) ✦`, { label: 'Annuler', run: () => POST('/api/ai/undo', { batch: r.batch }).then(refresh) });
      refresh();
    } catch (e) { fail(e); }
  };
}

// ---------- Demander à l'IA (l'IA agit dans l'app) ----------
function openCommand(initial = '') {
  const examples = [`Reporte tout ce qui concerne ${exampleArea(1)} à lundi`, `Crée une mission « Salon professionnel » dans ${exampleArea(0)} avec 4 tâches pour démarrer`, 'Qu’est-ce qui est en retard ?', 'Mets mes 3 tâches les plus urgentes dans Aujourd’hui'];
  const { box, close } = sheet(`
    <div class="sheet-head">${icon('sparkle', 18, 'var(--ai-1)')}<h3 class="ai-text">Demander à l’IA</h3><span class="spacer"></span><button class="icon-btn" data-x>${icon('x', 16, 'currentColor')}</button></div>
    <p class="reasons">Ton assistant local agit directement : il crée, replanifie, termine ou range des tâches. Tout ce qu’il touche est marqué ✦ et annulable.</p>
    <div class="cmd-row"><textarea id="cmd-text" rows="2" placeholder="Ex. ${esc(examples[0])}">${esc(initial)}</textarea><button class="icon-btn" id="cmd-mic" title="Dicter">${icon('mic', 18, 'currentColor')}</button></div>
    <div class="chips">${examples.map((x) => `<button class="chip" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="row-end"><button class="btn ai-btn" id="cmd-go">${icon('sparkle', 13, 'currentColor')} Exécuter</button></div>
    <div id="cmd-out"></div>`, { wide: true });
  $('[data-x]', box).onclick = close;
  const ta = $('#cmd-text', box);
  setTimeout(() => ta.focus(), 30);
  for (const c of $$('[data-ex]', box)) c.onclick = () => { ta.value = c.dataset.ex; ta.focus(); };
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } };
  $('#cmd-mic', box).onclick = () => { close(); openDictationForCommand(); };
  const run = async () => {
    const text = ta.value.trim();
    if (!text) return;
    const out = $('#cmd-out', box);
    out.innerHTML = `<div class="ai-card running"><span class="shimmer">L’IA lit tes tâches…</span></div>`;
    try {
      const job = await POST('/api/ai/command', { text });
      state.aiBusy = true;
      const r = await followJob(job, (j) => { const el = $('.shimmer', out); if (el) el.textContent = aiProgressText(j); });
      state.aiBusy = false;
      out.innerHTML = `<div class="ai-card"><div class="ai-answer">${esc(r.reponse || 'C’est fait.')}</div>
        ${r.actions.length ? `<ul class="ai-actions">${r.actions.map((a) => `<li>${icon('sparkle', 11, 'currentColor')} ${esc(a.label)}</li>`).join('')}</ul>` : ''}
        ${r.errors?.length ? `<div class="reasons">⚠️ ${r.errors.map(esc).join(' · ')}</div>` : ''}
        ${r.batch ? `<div class="row-end"><button class="btn small" id="cmd-undo">${icon('undo', 12, 'currentColor')} Annuler tout</button></div>` : ''}</div>`;
      $('#cmd-undo', out)?.addEventListener('click', async () => { const u = await POST('/api/ai/undo', { batch: r.batch }); toast(`${u.undone} action(s) annulée(s)`); refresh(); $('#cmd-undo', out).remove(); });
      ta.value = '';
      refresh();
    } catch (e) {
      state.aiBusy = false;
      out.innerHTML = `<div class="card"><p>❌ ${esc(e.message)}</p></div>`;
    }
  };
  $('#cmd-go', box).onclick = run;
}

// Dictée vocale d'une commande : on enregistre, on transcrit, puis on ouvre la commande pré-remplie.
async function openDictationForCommand() {
  const { box, close } = sheet(`<div class="sheet-head">${icon('mic', 18, 'var(--accent)')}<h3>Parle à l’IA</h3></div><div class="mic-zone"><button class="mic-btn on" id="mic-btn">${icon('mic', 28, '#fff')}</button><span id="mic-status" class="reasons">J’écoute… clique pour terminer</span></div>`);
  try {
    const rec = await recordWav();
    $('#mic-btn', box).onclick = async () => {
      $('#mic-status', box).textContent = 'Transcription…';
      const { blob } = await rec.stop();
      const res = await fetch('/api/voice/transcribe?lang=fr', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: blob });
      const data = await res.json();
      close();
      if (!res.ok) return fail(new Error(data.error));
      openCommand(data.text);
    };
  } catch (e) { close(); fail(e); }
}

// ---------- Agent d'optimisation ----------
async function openOptimizer(params, label) {
  const { box, close } = sheet(`<div class="sheet-head">${icon('sparkle', 18, 'var(--ai-1)')}<h3 class="ai-text">Optimiser « ${esc(label)} »</h3><span class="spacer"></span><button class="icon-btn" data-x>${icon('x', 16, 'currentColor')}</button></div>
    <div id="opt-out"><div class="ai-card running"><span class="shimmer">L’agent relit tes tâches…</span></div></div>`, { wide: true });
  $('[data-x]', box).onclick = close;
  const out = $('#opt-out', box);
  try {
    const job = await POST('/api/ai/optimize', params);
    const r = await followJob(job, (j) => { const el = $('.shimmer', out); if (el) el.textContent = aiProgressText(j); });
    if (!r.actions.length) { out.innerHTML = `<div class="ai-card"><p>${esc(r.analyse || 'Rien à améliorer : tout est clair et bien rangé 👌')}</p></div>`; return; }
    const batch = `agent-${Date.now().toString(36)}`;
    out.innerHTML = `<div class="ai-card"><p>${esc(r.analyse || '')}</p>
      <div class="opt-list">${r.actions.map((a, i) => `<div class="opt-item" data-i="${i}"><div><div><b>${esc(a.label)}</b></div><div class="reasons">${esc(a.title)}${a.reason ? ` — ${esc(a.reason)}` : ''}${a.steps ? `<br>${a.steps.map(esc).join(' · ')}` : ''}</div></div><button class="btn small ai-btn" data-apply="${i}">Appliquer</button></div>`).join('')}</div>
      <div class="row-end"><button class="btn small" id="opt-undo" hidden>${icon('undo', 12, 'currentColor')} Annuler</button><button class="btn ai-btn" id="opt-all">Tout appliquer</button></div></div>`;
    const apply = async (i) => {
      const btn = $(`[data-apply="${i}"]`, out);
      if (!btn || btn.disabled) return;
      await POST('/api/ai/optimize/apply', { action: r.actions[i], batch });
      btn.disabled = true;
      btn.textContent = '✓';
      $('#opt-undo', out).hidden = false;
    };
    for (const b of $$('[data-apply]', out)) b.onclick = () => apply(Number(b.dataset.apply)).then(refresh, fail);
    $('#opt-all', out).onclick = async () => { for (let i = 0; i < r.actions.length; i++) await apply(i).catch(() => {}); toast('Optimisations appliquées ✦'); refresh(); };
    $('#opt-undo', out).onclick = async () => { const u = await POST('/api/ai/undo', { batch }); toast(`${u.undone} changement(s) annulé(s)`); close(); refresh(); };
  } catch (e) {
    out.innerHTML = `<div class="card"><p>❌ ${esc(e.message)}</p></div>`;
  }
}

// ---------- Rapport du jour ----------
async function renderReport() {
  const date = state.reportDate || todayIso();
  setHeader('Rapport du jour', esc(dayLabel(date, { long: true })), `<div class="seg"><button data-rday="-1">‹</button><button data-rday="0">Aujourd'hui</button><button data-rday="1">›</button></div><button class="btn ai-btn" data-act="evening-report">${icon('moon', 13, 'currentColor')} Bilan IA + demain</button>`, 'report');
  $('#content').innerHTML = '<div class="empty">Calcul…</div>';
  const [r, quote] = await Promise.all([GET(`/api/report?date=${date}`), GET(`/api/quote?kind=evening&date=${date}`)]);
  const maxH = Math.max(1, ...r.hours);
  const circ = 2 * Math.PI * 34;
  let html = `<div class="report-top">
    <div class="score-ring"><svg viewBox="0 0 80 80" width="96" height="96"><circle cx="40" cy="40" r="34" fill="none" stroke="var(--line)" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="url(#sg)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(r.score / 100) * circ} ${circ}" transform="rotate(-90 40 40)"/><defs><linearGradient id="sg"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--today)"/></linearGradient></defs></svg><div class="score-v">${r.score}<small>/100</small></div></div>
    <div><div class="report-label">${esc(r.label)}</div><div class="reasons">${r.completed.length} terminée(s)${r.planned ? ` sur ${r.planned} prévue(s)` : ''} · ${esc(r.time.total)} suivies${r.time.focus_sessions ? ` · ${r.time.focus_sessions} session(s) focus` : ''}</div>
    <div class="reasons">Moyenne 7 jours : ${r.average_7_days.completed.toFixed(1)} tâches · ${duration(r.average_7_days.seconds)}</div></div></div>`;
  html += `<div class="stat-row">
    <div class="stat"><div class="v">${r.completed.length}</div><div class="l">tâches terminées</div></div>
    <div class="stat"><div class="v">${duration(r.time.total_seconds)}</div><div class="l">temps suivi</div></div>
    <div class="stat"><div class="v">${r.activity ? duration(r.activity.active_seconds) : '—'}</div><div class="l">${r.activity ? 'actif sur le Mac' : 'capteur désactivé'}</div></div>
    <div class="stat"><div class="v">${r.overdue}</div><div class="l">en retard</div></div></div>`;
  if (r.hours.some(Boolean)) html += `<div class="group"><div class="group-title">Heures de travail</div><div class="days-chart hours">${r.hours.map((m, h) => `<div class="day-col" title="${h} h : ${m} min"><div class="b" style="height:${(m / maxH) * 90}%"></div><div class="d">${h % 3 === 0 ? h : ''}</div></div>`).join('')}</div></div>`;
  if (r.time.areas.length) html += `<div class="group"><div class="group-title">Temps par projet</div><div class="bars">${r.time.areas.map((a) => `<div class="bar-row"><span class="name">${esc(a.area_title)}</span><div class="bar-track"><div class="bar" style="width:${a.share * 100}%;background:${esc(a.color || 'var(--accent)')}"></div></div><span class="val">${esc(a.human)} · ${Math.round(a.share * 100)} %</span></div>`).join('')}</div></div>`;
  if (r.completed.length) html += `<div class="group"><div class="group-title">Terminé</div>${r.completed.map((t) => `<div class="entry"><span class="check done" style="width:15px;height:15px"></span><span class="what">${esc(t.title)} <span class="reasons">${esc(t.project || t.area || '')}</span></span></div>`).join('')}</div>`;
  if (r.activity?.apps?.length) html += `<div class="group"><div class="group-title">Applications</div>${r.activity.apps.map((a) => `<div class="entry"><span class="what">${esc(a.app)}</span><span class="dur">${duration(a.seconds)}</span></div>`).join('')}</div>`;
  if (r.tips.length) html += `<div class="card"><h3>Conseils</h3>${r.tips.map((t) => `<p>• ${esc(t)}</p>`).join('')}</div>`;
  html += `<blockquote class="quote big">« ${esc(quote.text)} »<br><span>— ${esc(quote.author)}${quote.source ? `, <em>${esc(quote.source)}</em>` : ''}</span></blockquote>`;
  const ev = date === todayIso() ? state.aiToday?.evening : null;
  if (ev?.status === 'done' || ev?.status === 'fallback') html += `<div class="ai-card brief"><div class="brief-body"><div class="summary ai-text-block">${markdown(ev.content)}</div></div></div>`;
  $('#content').innerHTML = html;
  for (const b of $$('[data-rday]')) b.onclick = () => { const n = Number(b.dataset.rday); state.reportDate = n === 0 ? todayIso() : addDays(date, n); renderReport(); };
}
document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-act="evening-report"]')) return;
  try {
    await POST('/api/ai/report', { kind: 'evening', force: true });
    toast('Bilan du soir en préparation : il apparaîtra dans Aujourd’hui.');
    go({ type: 'today' });
  } catch (err) { fail(err); }
});

// ---------- Matrice urgent / important ----------
async function renderMatrix() {
  setHeader('Matrice des priorités', 'Urgent / important : décide vite quoi faire, planifier, expédier ou lâcher.', '', 'matrix');
  const m = await GET('/api/matrix');
  const quad = (key, title, hint, cls) => `<div class="quad ${cls}"><div class="quad-title">${title}<span class="reasons">${hint}</span></div>${m[key].length ? m[key].slice(0, 12).map((t) => `<div class="quad-item ${t.ai_origin ? 'ai' : ''}" data-open="${t.id}"><span class="check" data-done="${t.id}"></span><span>${esc(t.title)}</span><span class="reasons">${esc(t.project_title || t.area_title || '')}</span></div>`).join('') : '<div class="reasons" style="padding:8px">Rien ici</div>'}</div>`;
  $('#content').innerHTML = `<div class="matrix">
    ${quad('do', '🔥 À faire maintenant', 'urgent et important', 'q-do')}
    ${quad('plan', '📅 À planifier', 'important, pas urgent', 'q-plan')}
    ${quad('delegate', '⚡ À expédier', 'urgent, peu important', 'q-delegate')}
    ${quad('later', '🌙 Plus tard', 'ni urgent ni important', 'q-later')}</div>
    <p class="reasons" style="margin-top:12px">Important = priorité moyenne ou haute, ou tag « important ». Urgent = échéance dans 2 jours ou moins, ou tag « urgent ».</p>`;
  for (const el of $$('[data-open]')) el.onclick = (e) => { if (e.target.closest('[data-done]')) return; openTask(el.dataset.open); };
  for (const el of $$('[data-done]')) el.onclick = async () => { await POST(`/api/tasks/${el.dataset.done}/complete`).catch(fail); renderMatrix(); loadSidebar(); };
}

// ---------- Assistant IA ----------
async function renderAI() {
  setHeader('<span class="ai-text">Assistant IA</span>', 'Ton IA locale : elle prépare tes journées, range tes dictées et agit quand tu lui demandes.', `<button class="btn ai-btn" id="ai-ask">${icon('sparkle', 13, 'currentColor')} Demander à l’IA</button>`, 'sparkle');
  $('#content').innerHTML = '<div class="empty">Chargement…</div>';
  const [st, actions, reports] = await Promise.all([GET('/api/ai/status?fresh=1'), GET('/api/ai/actions?limit=60'), GET('/api/ai/reports?limit=10')]);
  const gpu = st.loaded?.gpu_percent;
  let html = `<div class="stat-row">
    <div class="stat"><div class="v">${st.available ? '● En ligne' : '○ Hors ligne'}</div><div class="l">${esc(st.model || st.configured_model || '')}</div></div>
    <div class="stat"><div class="v">${st.last_speed ? `${st.last_speed} mots/s` : '—'}</div><div class="l">vitesse de la dernière réponse</div></div>
    <div class="stat"><div class="v">${st.loaded ? `${gpu} % GPU` : 'non chargé'}</div><div class="l">${st.loaded ? 'modèle en mémoire' : 'se charge à la première demande'}</div></div>
    <div class="stat"><div class="v">${st.whisper?.available ? '● Prête' : '○ Absente'}</div><div class="l">transcription vocale</div></div></div>`;
  if (!st.available) html += `<div class="card"><h3>L’IA locale ne répond pas</h3><p>${esc(st.error || st.hint || '')}</p><p>Ordo continue de marcher sans elle : briefings et dictée passent en mode simple.</p></div>`;
  if (st.loaded && gpu < 100) html += `<div class="card"><h3>Pour accélérer</h3><p>${100 - gpu} % du modèle tourne sur le processeur, ce qui le ralentit. Dans le Terminal : <code>sudo sysctl iogpu.wired_limit_mb=20480</code> (à refaire après un redémarrage), ou un contexte plus petit dans les réglages.</p></div>`;
  html += `<div class="card"><h3>Agents</h3><div class="chips">
    <button class="chip ai-chip" data-agent="inbox">${icon('sparkle', 11, 'currentColor')} Trier « À classer »</button>
    <button class="chip ai-chip" data-agent="today">${icon('sparkle', 11, 'currentColor')} Optimiser Aujourd’hui</button>
    <button class="chip ai-chip" data-agent="anytime">${icon('sparkle', 11, 'currentColor')} Relire À tout moment</button>
    <button class="chip ai-chip" data-agent="brief">${icon('sparkle', 11, 'currentColor')} Refaire le briefing</button>
    <button class="chip ai-chip" data-agent="evening">${icon('moon', 11, 'currentColor')} Bilan du soir</button></div></div>`;
  const batches = new Map();
  for (const a of actions) (batches.get(a.batch) || batches.set(a.batch, []).get(a.batch)).push(a);
  html += `<div class="group"><div class="group-title">Ce que l’IA a fait <span class="sub">${actions.length} action(s) récentes</span></div>${actions.length ? [...batches].map(([b, list]) => `<div class="ai-batch"><div class="ai-batch-head"><span class="ai-pill">${icon('sparkle', 11, 'currentColor')} ${esc(AI_SOURCES[list[0].source] || list[0].source)}</span><span class="reasons">${new Date(list[0].created_at).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span><span class="spacer"></span>${list.some((a) => !a.undone) ? `<button class="btn small" data-undo-batch="${esc(b)}">${icon('undo', 12, 'currentColor')} Annuler</button>` : '<span class="reasons">annulé</span>'}</div>${list.map((a) => `<div class="entry ${a.undone ? 'is-undone' : ''}"><span class="what">${esc(a.label)}</span></div>`).join('')}</div>`).join('') : '<div class="empty" style="padding:20px">Rien pour l’instant.</div>'}</div>`;
  if (reports.length) html += `<div class="group"><div class="group-title">Briefings et bilans</div>${reports.map((r) => `<details class="report-item"><summary>${r.kind === 'evening' ? '🌙 Bilan' : '☀️ Briefing'} · ${esc(dayLabel(r.day, { long: true }))} <span class="reasons">${esc(r.status)}${r.model ? ` · ${esc(r.model)}` : ''}</span></summary><div class="summary">${markdown(r.content || r.error || '')}</div></details>`).join('')}</div>`;
  $('#content').innerHTML = html;
  $('#ai-ask').onclick = () => openCommand();
  for (const b of $$('[data-undo-batch]')) b.onclick = async () => { const u = await POST('/api/ai/undo', { batch: b.dataset.undoBatch }); toast(`${u.undone} action(s) annulée(s)`); refresh(); };
  for (const b of $$('[data-agent]')) {
    b.onclick = async () => {
      const a = b.dataset.agent;
      if (a === 'brief' || a === 'evening') { await POST('/api/ai/report', { kind: a === 'brief' ? 'morning' : 'evening', force: true }).catch(fail); toast('En préparation : résultat dans Aujourd’hui'); return go({ type: 'today' }); }
      openOptimizer({ scope: a }, VIEWS[a]?.title || a);
    };
  }
}

// ---------- Réglages ----------
async function renderSettings() {
  setHeader('Réglages & import', '', '', 'settings');
  const [info, st, ai, auto] = await Promise.all([GET('/api/info'), GET('/api/settings'), GET('/api/ai/status').catch(() => ({})), GET('/api/system/autostart').catch(() => ({}))]);
  state.settings = st;
  const config = JSON.stringify({ mcpServers: { ordo: { command: info.node, args: ['--disable-warning=ExperimentalWarning', info.mcp] } } }, null, 2);
  const days = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const field = (label, html, hint = '') => `<div class="set-row"><label>${label}</label><div>${html}${hint ? `<div class="reasons">${hint}</div>` : ''}</div></div>`;
  const toggle = (key) => `<label class="switch"><input type="checkbox" data-set="${key}" ${st[key] ? 'checked' : ''}><span></span></label>`;
  const time = (key) => `<input type="time" data-set="${key}" value="${esc(st[key] || '')}">`;
  const num = (key, min = 0, max = 600) => `<input type="number" data-set="${key}" min="${min}" max="${max}" value="${esc(st[key])}" style="width:80px">`;
  $('#content').innerHTML = `
    <div class="card"><h3>🔔 Notifications et rappels</h3>
      ${field('Notifications Mac', toggle('notifications_enabled'), 'Rappels de tâches, priorités, pauses, fin de focus et bilan, même quand l’onglet est fermé (le serveur Ordo doit tourner).')}
      ${field('Tes priorités du jour', time('morning_briefing'), 'Notification avec ton top 3 et la citation du matin.')}
      ${field('Rappels de priorités', `<input data-set="priority_reminders" data-list value="${esc((st.priority_reminders || []).join(', '))}" placeholder="11:30, 15:30">`, 'Heures séparées par des virgules.')}
      ${field('Pause après', `${num('break_after_minutes', 0, 240)} min de travail continu`, '0 = pas de rappel de pause.')}
      ${field('Bilan du soir', time('daily_report_time'))}
      ${field('Jours de travail', `<div class="seg" id="workdays">${days.map((d, i) => `<button data-day="${i}" class="${(st.workdays || []).includes(i) ? 'on' : ''}">${d}</button>`).join('')}</div>`)}
      ${field('Heures calmes', `${time('quiet_start')} → ${time('quiet_end')}`, 'Pas de rappel de pause ni de priorité pendant ces heures.')}
      <button class="btn" id="test-notif">Tester une notification</button></div>
    <div class="card"><h3>🎯 Focus</h3>
      ${field('Session focus', `${num('focus_minutes', 5, 180)} min`)}
      ${field('Pause courte', `${num('short_break_minutes', 1, 60)} min`)}
      ${field('Objectif du jour', `${num('daily_focus_goal_minutes', 30, 720)} min de travail suivi`, 'Sert au score du rapport du jour.')}</div>
    <div class="card"><h3>📡 Capteur d’activité</h3>
      ${field('Activer', toggle('activity_sensor'), 'Chaque minute : l’app au premier plan et si le Mac est inactif. Rien ne quitte ton Mac. Sert au rapport du jour et aux rappels de pause.')}
      ${field('Inactif après', `${num('idle_threshold_minutes', 1, 60)} min sans clavier ni souris`)}</div>
    <div class="card ai-card"><h3>${icon('sparkle', 14, 'currentColor')} IA locale</h3>
      <p>${ai.available ? `● En ligne : <b>${esc(ai.model)}</b>${ai.last_speed ? ` · ${ai.last_speed} mots/s` : ''}` : `○ ${esc(ai.error || ai.hint || 'Hors ligne')}`} · transcription : ${ai.whisper?.available ? '● prête' : `○ ${esc(ai.whisper?.hint || 'absente')}`}</p>
      ${field('Activer l’IA', toggle('ai_enabled'))}
      ${field('Pilote automatique', toggle('ai_autopilot'), 'Chaque matin, l’IA range elle-même ta journée (priorités dans Aujourd’hui, surplus reporté). Marqué ✦ et annulable en un clic.')}
      ${field('Briefing à partir de', time('ai_morning_time'), 'Préparé en arrière-plan à cette heure, ou à l’ouverture de l’app si elle était fermée.')}
      ${field('Ton prénom', `<input data-set="user_name" value="${esc(st.user_name || '')}" placeholder="facultatif">`)}
      ${field('Modèle', `<input data-set="ai_model" value="${esc(st.ai_model)}" list="models-list"><datalist id="models-list">${(ai.models || []).map((m) => `<option value="${esc(m.name)}">`).join('')}</datalist>`, (ai.models || []).length ? `Installés : ${ai.models.map((m) => esc(m.name)).join(', ')}` : '')}
      ${field('Mémoire de contexte', `${num('ai_num_ctx', 2048, 32768)} jetons`, 'Plus petit = plus rapide et moins de mémoire. 6144 convient à un Mac 24 Go.')}
      ${field('Garder en mémoire', `<input data-set="ai_keep_alive" value="${esc(st.ai_keep_alive)}" style="width:80px">`, 'Ex. 5m, 30m : le modèle reste chargé ce temps après usage (réponses suivantes plus rapides, mais 17 Go occupés).')}
      ${field('Adresse Ollama', `<input data-set="ai_url" value="${esc(st.ai_url)}">`)}
      <button class="btn" id="ai-warm">Précharger le modèle</button></div>
    ${auto.supported ? `<div class="card"><h3>🚀 Démarrage automatique</h3>
      ${field('Lancer Ordo et l’IA avec le Mac', `<label class="switch"><input type="checkbox" id="autostart" ${auto.ordo ? 'checked' : ''}><span></span></label>`, 'Ordo et Ollama démarrent seuls à l’ouverture de ta session et redémarrent s’ils s’arrêtent. Pas besoin de mot de passe administrateur.')}
      <div id="autostart-state" class="reasons">${auto.ordo ? `Actif${auto.ollama ? ' (Ordo + IA locale)' : ' (Ordo)'}${auto.managed ? '' : ' · prendra le relais au prochain démarrage'}` : 'Inactif : Ordo se lance avec « Lancer Ordo.command ».'}</div></div>` : ''}
    <div class="card"><h3>Importer depuis Things 3</h3>
      <p>Copie toutes tes tâches, projets, zones, sections, tags, checklists, échéances et rappels depuis la base locale de Things. Les zones Things deviennent des projets Ordo, et les projets Things des missions. Ré-importable sans doublon.</p>
      <p>Si macOS bloque l’accès : Réglages Système → Confidentialité et sécurité → Accès complet au disque → active « Terminal » (ou l’app qui lance Ordo), puis relance Ordo.</p>
      <div class="inline-form" style="padding:6px 0"><input id="things-path" placeholder="Chemin de main.sqlite (vide = détection automatique)" style="flex:1;min-width:240px"><button class="btn primary" id="import-things">Importer</button></div>
      <div id="import-result" class="reasons"></div></div>
    <div class="card"><h3>Connecteur MCP pour Claude</h3>
      <p>Dans le Terminal, depuis le dossier d’Ordo : <code>npm run setup-mcp</code>. Ça l’ajoute à Claude Desktop et à Claude Code, puis redémarre Claude Desktop. Ce que Claude crée ou modifie apparaît avec le marquage ✦.</p>
      <pre class="code">${esc(config)}</pre>
      <p>Claude Code : <code>claude mcp add ordo -s user -- "${esc(info.node)}" --disable-warning=ExperimentalWarning "${esc(info.mcp)}"</code></p></div>
    <div class="card"><h3>Raccourcis (comme dans Things)</h3><p>
      <b>⌘1 … ⌘6</b> (ou ⌥1…⌥6) : À classer, Aujourd’hui, À venir, À tout moment, Un jour, Archive · <b>N</b> ou <b>Espace</b> : nouvelle tâche · <b>⌘F</b> ou <b>/</b> : recherche · <b>⌘K</b> : terminer la tâche sélectionnée (sinon recherche)<br>
      Tâche sélectionnée : <b>T</b> Aujourd’hui · <b>E</b> Ce soir · <b>R</b> À tout moment · <b>O</b> Un jour · <b>F</b> session focus · <b>⌘↩</b> terminer (⌘T, ⌘E, ⌘R, ⌘O marchent quand le navigateur les laisse passer)<br>
      <b>D</b> : dicter · <b>I</b> : demander à l’IA · Saisie rapide : <b>#tag</b>, <b>!</b>/<b>!!</b>/<b>!!!</b>, <b>@demain</b>, <b>@lundi</b>, <b>@ce-soir</b>, <b>@un-jour</b></p></div>
    <div class="card"><h3>Données</h3><p>Toutes tes données sont dans un seul fichier sur ce Mac : <code>${esc(info.db)}</code>. Sauvegarde-le pour faire une copie de sécurité.</p>
      <button class="btn danger" id="clear-activity">Effacer l’historique du capteur</button></div>`;
  const save = async (patch) => {
    try {
      state.settings = await PATCH('/api/settings', patch);
      toast('Réglage enregistré');
    } catch (e) { fail(e); }
  };
  for (const el of $$('[data-set]')) {
    el.onchange = () => {
      const k = el.dataset.set;
      let v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
      if ('list' in el.dataset) v = el.value.split(',').map((x) => x.trim()).filter(Boolean);
      save({ [k]: v });
    };
  }
  for (const b of $$('#workdays button')) {
    b.onclick = () => {
      b.classList.toggle('on');
      save({ workdays: $$('#workdays button.on').map((x) => Number(x.dataset.day)) });
    };
  }
  $('#test-notif').onclick = () => POST('/api/notifications/test').then(() => toast('Notification envoyée (regarde en haut à droite de l’écran)'), fail);
  $('#ai-warm').onclick = () => POST('/api/ai/warmup').then((r) => toast(r.already_loaded ? 'Déjà en mémoire' : r.ok ? 'Chargement du modèle en cours (≈ 20 s)' : 'IA indisponible'), fail);
  if ($('#autostart')) $('#autostart').onchange = async (e) => {
    const on = e.target.checked;
    try {
      await POST('/api/system/autostart', { on });
      $('#autostart-state').textContent = on ? 'Activation… Ordo redémarre, la page se recharge dans quelques secondes.' : 'Démarrage automatique retiré.';
      if (on) {
        // Le serveur est remplacé par la version automatique : on attend qu'il revienne.
        await sleep(4000);
        for (let i = 0; i < 20; i++) {
          try { await GET('/api/counts'); return location.reload(); } catch { await sleep(1500); }
        }
      }
    } catch (err) { fail(err); }
  };
  $('#clear-activity').onclick = async () => { if (await confirmBox('Effacer tout l’historique d’activité ?')) POST('/api/activity/clear').then(() => toast('Historique effacé'), fail); };
  $('#import-things').onclick = async () => {
    const out = $('#import-result');
    out.textContent = 'Import en cours…';
    try {
      const r = await POST('/api/import/things', { path: $('#things-path').value.trim() || undefined });
      out.textContent = `✅ ${r.tasks} tâches, ${r.projects} missions, ${r.areas} projets, ${r.headings} sections, ${r.tags} tags, ${r.checklist_items} éléments de checklist importés depuis ${r.file}`;
      loadSidebar();
    } catch (e) {
      out.textContent = `❌ ${e.message}`;
    }
  };
}
