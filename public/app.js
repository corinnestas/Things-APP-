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
};
const COLORS = { inbox: '#4a8fd6', today: 'var(--today)', upcoming: '#d0564b', anytime: '#4f9b8a', someday: 'var(--someday)', logbook: '#5d9a5a', trash: 'var(--muted)', time: 'var(--accent)', summary: '#8a6fc4', settings: 'var(--muted)', area: 'var(--muted)', tag: 'var(--muted)' };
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
    item('time'),
  ].join('');

  const byArea = new Map(state.areas.map((a) => [a.id, []]));
  const loose = [];
  for (const p of state.projects) (byArea.get(p.area_id) || loose).push(p);
  const projItem = (p) => navItem({ label: p.title, iconHtml: ring(p.progress), count: p.open_tasks || '', active: v.type === 'project' && v.id === p.id, cls: 'project', attrs: `data-project="${p.id}" data-drop="project:${p.id}"` });

  let html = '';
  if (loose.length) html += `<div class="nav-section">${loose.map(projItem).join('')}</div>`;
  for (const a of state.areas) {
    html += `<div class="nav-section">${navItem({ label: a.title, iconHtml: icon('area'), active: v.type === 'area' && v.id === a.id, cls: 'area', attrs: `data-area="${a.id}" data-drop="area:${a.id}"` })}${byArea.get(a.id).map(projItem).join('')}</div>`;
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
  pill.innerHTML = `${icon('time', 16, '#fff')}<span class="t-title" title="${esc(t.task_title || t.project_title)}">${esc(t.task_title || t.project_title || 'Minuteur')}</span><span class="t-time"></span><button id="timer-stop">Stop</button>`;
  tickTimer();
}
function tickTimer() {
  const t = state.timer;
  if (!t) return;
  const el = $('#timer-pill .t-time');
  if (el) el.textContent = clock((Date.now() - t._startMs) / 1000);
}
setInterval(tickTimer, 1000);
$('#timer-pill').addEventListener('click', async (e) => {
  if (e.target.id === 'timer-stop') {
    const r = await POST('/api/timer/stop').catch(fail);
    if (r) toast(`${duration(r.duration_seconds)} enregistrées sur ${r.task_title || r.project_title}`);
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
  qa.hidden = ['logbook', 'trash', 'time', 'summary', 'settings'].includes(v.type);
  document.title = `${titleOf(v)} · Ordo`;
  if (v.type === 'project') return renderProject();
  if (v.type === 'area') return renderArea();
  if (v.type === 'time') return renderTime();
  if (v.type === 'summary') return renderSummary();
  if (v.type === 'settings') return renderSettings();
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
    if (!state.tasks.length) return empty('☀️', "Rien de prévu aujourd'hui. Profite !");
    $('#content').innerHTML = group(null, day) + (evening.length ? group(`${icon('moon', 16, 'var(--evening)')} Ce soir`, evening) : '');
    return bindList();
  }
  if (v.type === 'upcoming') return renderUpcoming();
  if (v.type === 'anytime') return renderGrouped(state.tasks);
  if (v.type === 'someday') return renderGrouped(state.tasks);
  if (v.type === 'logbook') return renderLogbook();
  if (v.type === 'inbox' && !state.tasks.length) return empty('📥', 'Rien à classer. Bravo !');
  return renderList(state.tasks);
}

function titleOf(v) {
  if (v.type === 'project') return state.project?.title || 'Projet';
  if (v.type === 'area') return state.areas.find((a) => a.id === v.id)?.title || 'Zone';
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
  const checkCls = t.status === 'completed' ? 'done' : t.status === 'canceled' ? 'canceled' : '';
  const draggable = ['inbox', 'today', 'anytime', 'someday', 'project', 'area', 'tag'].includes(v) && t.status === 'open';
  return `<div class="task ${t.status !== 'open' ? 'is-done' : ''} ${state.selectedId === t.id ? 'selected' : ''}" data-id="${t.id}" ${draggable ? 'draggable="true"' : ''}>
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
  if (p.area_title) sub.push(`<a href="#/area/${p.area_id}" style="color:inherit">${esc(p.area_title)}</a>`);
  if (p.deadline) sub.push(`${icon('flag', 12, 'currentColor')} échéance ${esc(dayLabel(p.deadline, { long: true }))}`);
  if (p.start === 'someday') sub.push('Un jour');
  else if (p.start_date && p.start_date > todayIso()) sub.push(`commence ${esc(dayLabel(p.start_date))}`);
  sub.push(`${p.completed_tasks}/${p.completed_tasks + p.open_tasks} terminées`);
  if (p.time_spent_seconds) sub.push(`${icon('time', 12, 'currentColor')} ${duration(p.time_spent_seconds)}`);
  const timerOn = state.timer && state.timer.project_id === p.id && !state.timer.task_id;
  setHeader(
    `${ring(p.progress, 22)}<span contenteditable="true" id="project-title" spellcheck="false">${esc(p.title)}</span>`,
    `<div>${sub.map((x) => `<span class="sub-item">${x}</span>`).join(' · ')}</div><textarea id="project-notes" rows="1" placeholder="Notes du projet…">${esc(p.notes)}</textarea>`,
    `<button class="btn" data-act="project-timer">${icon(timerOn ? 'stop' : 'play', 13, 'currentColor')} ${timerOn ? 'Stop' : 'Minuteur'}</button>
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
  if (!open.length && !p.headings.length && !done.length) html = `<div class="empty"><span class="big">🗂️</span>Projet vide : ajoute une première tâche ci-dessus.</div>`;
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
  if (!a) return empty('🤷', 'Zone introuvable.');
  const projects = state.projects.filter((p) => p.area_id === a.id);
  setHeader(
    `<span contenteditable="true" id="area-title" spellcheck="false">${esc(a.title)}</span>`,
    `${projects.length} projet${projects.length > 1 ? 's' : ''} · ${state.tasks.length} tâche${state.tasks.length > 1 ? 's' : ''}`,
    `<button class="btn" data-act="new-project-in-area">+ Projet</button><button class="btn danger" data-act="delete-area">Supprimer la zone</button>`,
    'area',
  );
  let html = '';
  if (projects.length) {
    html += `<div class="project-cards">${projects.map((p) => `<button class="project-card" data-project-card="${p.id}">${ring(p.progress, 22)}<div><div>${esc(p.title)}</div><div class="pc-meta">${p.open_tasks} à faire${p.deadline ? ` · échéance ${esc(dayLabel(p.deadline))}` : ''}${p.time_spent_seconds ? ` · ${duration(p.time_spent_seconds)}` : ''}</div></div></button>`).join('')}</div>`;
  }
  html += state.tasks.length ? group('Tâches', state.tasks) : '';
  $('#content').innerHTML = html || '<div class="empty"><span class="big">🧭</span>Ajoute des projets ou des tâches à cette zone.</div>';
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
  const dayMap = Object.fromEntries(r.days.map((d) => [d.day, d.seconds]));
  const showDays = Math.min(days, 31);
  const dayList = Array.from({ length: showDays }, (_, i) => addDays(todayIso(), -(showDays - 1 - i)));
  const maxDay = Math.max(1, ...dayList.map((d) => dayMap[d] || 0));
  const activeDays = r.days.filter((d) => d.seconds > 0).length;

  const projectOptions = state.projects.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('');
  let html = `<div class="stat-row">
      <div class="stat"><div class="v">${duration(r.total_seconds)}</div><div class="l">au total</div></div>
      <div class="stat"><div class="v">${r.projects.filter((p) => p.project_id).length}</div><div class="l">projets suivis</div></div>
      <div class="stat"><div class="v">${duration(activeDays ? r.total_seconds / activeDays : 0)}</div><div class="l">par jour travaillé</div></div>
      <div class="stat"><div class="v">${r.running ? clock(r.running.elapsed_seconds) : '—'}</div><div class="l">${r.running ? esc(r.running.task_title || r.running.project_title) : 'aucun minuteur en cours'}</div></div>
    </div>`;
  html += `<div class="group"><div class="group-title">Par projet</div><div class="bars">${r.projects.length ? r.projects.map((p) => `<div class="bar-row"><span class="name">${p.project_id ? `<a href="#/project/${p.project_id}" style="color:inherit">${esc(p.project_title)}</a>` : esc(p.project_title)}</span><div class="bar-track"><div class="bar" style="width:${(p.seconds / max) * 100}%"></div></div><span class="val">${duration(p.seconds)} · ${Math.round(p.share * 100)} %</span></div>`).join('') : '<div class="empty" style="padding:20px">Aucun temps enregistré sur cette période. Lance un minuteur depuis une tâche ou un projet (▶).</div>'}</div></div>`;
  if (days > 1) {
    html += `<div class="group"><div class="group-title">Par jour</div><div class="days-chart">${dayList.map((d) => `<div class="day-col" title="${esc(dayLabel(d, { long: true }))} : ${duration(dayMap[d] || 0)}"><div class="b" style="height:${((dayMap[d] || 0) / maxDay) * 90}%"></div><div class="d">${showDays <= 7 ? parseDay(d).toLocaleDateString('fr-FR', { weekday: 'short' }) : parseDay(d).getDate()}</div></div>`).join('')}</div></div>`;
  }
  if (r.top_tasks.length) {
    html += `<div class="group"><div class="group-title">Tâches les plus longues</div>${r.top_tasks.map((t) => `<div class="entry"><span class="what">${esc(t.task_title)} <span style="color:var(--muted)">${t.project_title ? `· ${esc(t.project_title)}` : ''}</span></span><span class="dur">${duration(t.seconds)}</span></div>`).join('')}</div>`;
  }
  html += `<div class="group"><div class="group-title">Ajouter du temps à la main</div>
    <form class="inline-form" id="log-form"><select name="project_id" required><option value="">Projet…</option>${projectOptions}</select>
    <input name="minutes" type="number" min="1" placeholder="minutes" required style="width:90px"><input name="date" type="date" value="${todayIso()}"><input name="note" placeholder="Note (facultatif)"><button class="btn primary">Ajouter</button></form></div>`;
  html += `<div class="group"><div class="group-title">Entrées <span class="sub">${entries.length}</span></div>${entries.slice(0, 200).map((e) => `<div class="entry"><span class="when">${new Date(e.started_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${new Date(e.started_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span><span class="what">${esc(e.task_title || e.project_title || 'Sans projet')} ${e.task_title && e.project_title ? `<span style="color:var(--muted)">· ${esc(e.project_title)}</span>` : ''}${e.note ? `<span style="color:var(--muted)"> — ${esc(e.note)}</span>` : ''}</span><span class="dur">${e.ended_at ? duration(e.duration_seconds) : 'en cours'}</span><button class="icon-btn" data-del-entry="${e.id}" title="Supprimer">${icon('x', 13, 'currentColor')}</button></div>`).join('') || '<div class="empty" style="padding:20px">Aucune entrée.</div>'}</div>`;
  $('#content').innerHTML = html;
  $('#log-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      await POST('/api/time', { ...f, minutes: Number(f.minutes) });
      toast('Temps ajouté');
      renderTime();
      loadSidebar();
    } catch (err) { fail(err); }
  });
  for (const b of $$('[data-del-entry]')) b.onclick = async () => { await DEL(`/api/time/${b.dataset.delEntry}`).catch(fail); renderTime(); };
}

// ---------- Vue résumé ----------
function markdown(md) {
  const lines = md.split('\n');
  let html = '';
  let list = null;
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/_\((.+?)\)_/g, '<em>($1)</em>');
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const l of lines) {
    let m;
    if ((m = l.match(/^(#{1,3}) (.*)/))) { close(); html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else if ((m = l.match(/^- (.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\d+\. (.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; }
    else if (l.trim()) { close(); html += `<p>${inline(l)}</p>`; }
    else close();
  }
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
  html += `<div class="card"><h3>Aller plus loin avec Claude</h3><p>Avec le connecteur MCP (voir Réglages), demande à Claude : « Fais-moi le point sur ma semaine », « Qu’est-ce que je devrais faire en premier ? », « Replanifie mes tâches en retard ». Il utilise ces mêmes données et peut modifier tes tâches.</p></div>`;
  $('#content').innerHTML = html;
  for (const r of $$('[data-open]')) r.addEventListener('click', (e) => { if (!e.target.closest('[data-plan]')) openTask(r.dataset.open); });
  for (const b of $$('[data-plan]')) b.onclick = async () => { await PATCH(`/api/tasks/${b.dataset.plan}`, { when: 'today' }).catch(fail); toast("Ajoutée à Aujourd'hui"); loadSidebar(); renderSummary(); };
}

// ---------- Réglages ----------
async function renderSettings() {
  setHeader('Réglages & import', '', '', 'settings');
  const info = await GET('/api/info');
  const config = JSON.stringify({ mcpServers: { ordo: { command: info.node, args: ['--disable-warning=ExperimentalWarning', info.mcp] } } }, null, 2);
  $('#content').innerHTML = `
    <div class="card"><h3>Importer depuis Things 3</h3>
      <p>Copie toutes tes tâches, projets, zones, sections, tags, checklists, échéances et rappels depuis la base locale de Things (sur ce Mac). Tu peux relancer l’import autant de fois que tu veux : rien n’est dupliqué, les éléments sont mis à jour.</p>
      <p>Si macOS bloque l’accès, autorise « Terminal » dans Réglages Système → Confidentialité et sécurité → Accès complet au disque, puis relance l’app.</p>
      <div class="inline-form" style="padding:6px 0"><input id="things-path" placeholder="Chemin de main.sqlite (laisser vide pour la détection automatique)" style="flex:1;min-width:240px"><button class="btn primary" id="import-things">Importer</button></div>
      <div id="import-result" class="reasons"></div></div>
    <div class="card"><h3>Connecteur MCP pour Claude</h3>
      <p>Le plus simple : dans le Terminal, depuis le dossier d’Ordo, lance <code>npm run setup-mcp</code>. Ça l’ajoute à Claude Desktop et à Claude Code, puis redémarre Claude Desktop.</p>
      <p>À la main, pour Claude Desktop (Réglages → Développeur → Modifier la configuration) :</p>
      <pre class="code">${esc(config)}</pre>
      <p>Pour Claude Code (ligne de commande) : <code>claude mcp add ordo -s user -- "${esc(info.node)}" --disable-warning=ExperimentalWarning "${esc(info.mcp)}"</code></p></div>
    <div class="card"><h3>Rappels</h3><p>Les rappels s’affichent quand Ordo est ouvert dans le navigateur.</p><button class="btn" id="notif-btn">Activer les notifications</button></div>
    <div class="card"><h3>Raccourcis clavier</h3><p><b>N</b> nouvelle tâche · <b>⌘K</b> ou <b>/</b> recherche · <b>Échap</b> fermer · tâche ouverte : <b>⌘↩</b> terminer.<br>Dans la saisie rapide : <b>#tag</b>, <b>!</b> / <b>!!</b> / <b>!!!</b> pour la priorité, <b>@demain</b>, <b>@lundi</b>, <b>@ce-soir</b>, <b>@un-jour</b>, <b>@2026-12-24</b>.</p></div>
    <div class="card"><h3>Données</h3><p>Toutes tes données sont dans un seul fichier sur ce Mac : <code>${esc(info.db)}</code>. Sauvegarde-le pour faire une copie de sécurité.</p></div>`;
  $('#import-things').onclick = async () => {
    const out = $('#import-result');
    out.textContent = 'Import en cours…';
    try {
      const r = await POST('/api/import/things', { path: $('#things-path').value.trim() || undefined });
      out.textContent = `✅ ${r.tasks} tâches, ${r.projects} projets, ${r.areas} zones, ${r.headings} sections, ${r.tags} tags, ${r.checklist_items} éléments de checklist importés depuis ${r.file}`;
      loadSidebar();
    } catch (e) {
      out.textContent = `❌ ${e.message}`;
    }
  };
  $('#notif-btn').onclick = () => Notification?.requestPermission().then((p) => toast(p === 'granted' ? 'Notifications activées' : 'Notifications refusées'));
}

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
    <div class="d-field"><label>Projet</label><select id="d-project">${projOpts.join('')}</select></div>
    ${t.project_id && proj?.headings?.length ? `<div class="d-field"><label>Section</label><select id="d-heading"><option value="">— Aucune —</option>${proj.headings.map((h) => `<option value="${h.id}" ${h.id === t.heading_id ? 'selected' : ''}>${esc(h.title)}</option>`).join('')}</select></div>` : ''}
    ${!t.project_id ? `<div class="d-field"><label>Zone</label><select id="d-area"><option value="">— Aucune —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === t.area_id ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select></div>` : ''}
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
          toast('Projet terminé 🎉');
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
        if (await confirmBox('Supprimer cette zone ? Ses projets et tâches sont conservés, sans zone.')) { await DEL(`/api/areas/${state.view.id}`); go({ type: 'today' }); }
        break;
      case 'copy-summary':
        await navigator.clipboard.writeText(state.summaryText || '');
        toast('Résumé copié');
        break;
    }
  } catch (err) { fail(err); }
});

async function projectMenu(p) {
  const areaOpts = `<option value="">— Aucune zone —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === p.area_id ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}`;
  const res = await modal(`<h3>Projet</h3>
    <label class="reasons">Zone</label><select name="area_id">${areaOpts}</select>
    <label class="reasons">Quand</label><select name="when"><option value="anytime" ${p.start === 'anytime' && !p.start_date ? 'selected' : ''}>À tout moment</option><option value="someday" ${p.start === 'someday' ? 'selected' : ''}>Un jour</option><option value="date" ${p.start_date ? 'selected' : ''}>À partir d’une date</option></select>
    <input type="date" name="start_date" value="${p.start_date || ''}">
    <label class="reasons">Échéance</label><input type="date" name="deadline" value="${p.deadline || ''}">
    <div class="modal-actions" style="justify-content:space-between"><span><button type="button" class="btn danger" data-modal="trash">Corbeille</button> <button type="button" class="btn" data-modal="cancel-project">Annuler le projet</button></span><span><button type="button" class="btn" data-modal="close">Fermer</button><button class="btn primary">Enregistrer</button></span></div>`);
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
  const r = await modal(`<h3>Nouveau projet</h3><input name="title" placeholder="Nom du projet" required>
    <select name="area_id"><option value="">— Aucune zone —</option>${state.areas.map((a) => `<option value="${a.id}" ${a.id === areaId ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select>
    <div class="modal-actions"><button type="button" class="btn" data-modal="close">Annuler</button><button class="btn primary">Créer</button></div>`);
  if (!r?.data?.title) return;
  try {
    const p = await POST('/api/projects', { title: r.data.title, area_id: r.data.area_id || undefined });
    go({ type: 'project', id: p.id });
  } catch (e) { fail(e); }
}
$('#new-project').onclick = () => newProject();
$('#new-area').onclick = async () => {
  const title = await prompt('Nouvelle zone (ex. Travail, Maison, Santé)');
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
      add('Projets', r.projects.map((p) => ({ icon: ring(p.progress), label: p.title, sub: p.area_title || '', run: () => go({ type: 'project', id: p.id }) })));
      add('Zones', r.areas.map((a) => ({ icon: icon('area'), label: a.title, run: () => go({ type: 'area', id: a.id }) })));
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
document.addEventListener('keydown', (e) => {
  const typing = e.target.closest('input, textarea, select, [contenteditable]');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (e.key === 'Escape') {
    if (!$('#palette').hidden) return closePalette();
    if (!$('#detail').hidden) return closeDetail();
    document.body.classList.remove('nav-open');
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.selectedId) { e.preventDefault(); toggleTask(state.selectedId).then(closeDetail); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'n' && !$('#quick-add').hidden) { e.preventDefault(); $('#quick-add-input').focus(); }
  if (e.key === '/') { e.preventDefault(); openPalette(); }
});

// ---------- Rappels ----------
function notifiedKey(t) { return `ordo-reminded-${t.id}-${todayIso()}`; }
async function checkReminders() {
  try {
    const list = await GET('/api/reminders');
    const now = new Date();
    const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    for (const t of list) {
      if (t.reminder > hm) continue;
      let seen = false;
      try { seen = !!localStorage.getItem(notifiedKey(t)); } catch {}
      if (seen) continue;
      try { localStorage.setItem(notifiedKey(t), '1'); } catch {}
      toast(`🔔 ${t.title}`, { label: 'Ouvrir', run: () => revealTask(t) });
      if (window.Notification?.permission === 'granted') new Notification('Ordo — rappel', { body: t.title });
    }
  } catch {}
}
setInterval(checkReminders, 30000);

// Rafraîchit quand on revient sur l'onglet (ex. après des changements faits par Claude via MCP).
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden && !document.activeElement?.closest('input, textarea, [contenteditable]')) loadSidebar().catch(() => {}); }, 60000);

route();
checkReminders();
