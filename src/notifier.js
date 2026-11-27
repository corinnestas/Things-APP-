// Planificateur de notifications d'Ordo : rappels de tâches, briefing, priorités, pauses, fin de focus, bilan du soir.
// Envoie des notifications Mac natives (osascript) et les garde dans l'historique pour l'app.
import { execFile } from 'node:child_process';
import { prioritize, dailyReport } from './insights.js';
import { quoteOfDay } from './quotes.js';
import { ensureMorningBriefing, generateReport, latestReport } from './ai.js';

const hhmm = (d = new Date()) => d.toTimeString().slice(0, 5);

function inQuietHours(s, now = hhmm()) {
  const { quiet_start: a, quiet_end: b } = s;
  if (!a || !b) return false;
  return a < b ? now >= a && now < b : now >= a || now < b;
}

const isWorkday = (s, d = new Date()) => (s.workdays || [1, 2, 3, 4, 5]).includes(d.getDay());

// Une heure « HH:MM » est atteinte si on est dans les 10 minutes qui suivent (le serveur a pu dormir).
function reached(time, now = new Date()) {
  if (!time) return false;
  const [h, m] = time.split(':').map(Number);
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  const diff = now - target;
  return diff >= 0 && diff < 10 * 60 * 1000;
}

function escapeAS(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').slice(0, 240);
}

export function nativeNotify(title, body, { sound = 'Glass', subtitle } = {}) {
  if (process.platform !== 'darwin' || process.env.ORDO_NO_NATIVE_NOTIFY) return;
  const script = `display notification "${escapeAS(body)}" with title "${escapeAS(title)}"${subtitle ? ` subtitle "${escapeAS(subtitle)}"` : ''}${sound ? ` sound name "${sound}"` : ''}`;
  execFile('/usr/bin/osascript', ['-e', script], { timeout: 5000 }, () => {});
}

export function createNotifier(store, { intervalMs = 30000 } = {}) {
  let timer = null;
  let lastBreakAt = Date.now();
  const listeners = new Set();

  function notify({ kind, title, body = '', task_id = null, dedupe = null, sound }) {
    const s = store.getSettings();
    const row = store.addNotification({ kind, title, body, task_id, dedupe });
    if (!row) return null; // déjà envoyée
    if (s.notifications_enabled) nativeNotify(title, body, { sound });
    for (const fn of listeners) fn(row);
    return row;
  }

  function topLine(limit = 3) {
    const report = latestReport(store, { day: store.today(), kind: 'morning' });
    const top = report?.data?.top3?.length ? report.data.top3.map((t) => t.title) : prioritize(store, { limit }).map((t) => t.title);
    return top.slice(0, limit);
  }

  function tick(now = new Date()) {
    const s = store.getSettings();
    const day = store.today();

    // 1. Rappels de tâches à heure fixe.
    for (const t of store.dueReminders()) {
      if (t.reminder <= hhmm(now)) notify({ kind: 'reminder', title: `⏰ ${t.title}`, body: t.project_title || t.area_title || 'Rappel Ordo', task_id: t.id, dedupe: `reminder:${t.id}:${day}:${t.reminder}` });
    }

    // 2. Briefing IA préparé en arrière-plan à partir de l'heure réglée (8 h par défaut).
    try {
      ensureMorningBriefing(store);
    } catch {}

    // 3. Notification « tes priorités du jour » + citation du matin.
    if (s.morning_briefing && reached(s.morning_briefing, now)) {
      const top = topLine();
      const q = quoteOfDay(day, 'morning');
      notify({ kind: 'morning', title: '☀️ Tes priorités du jour', body: top.length ? top.map((t, i) => `${i + 1}. ${t}`).join(' · ') : `« ${q.text} » — ${q.author}`, dedupe: `morning:${day}` });
    }

    const active = isWorkday(s, now) && !inQuietHours(s, hhmm(now));

    // 4. Rappels de priorités dans la journée.
    if (active) {
      for (const time of s.priority_reminders || []) {
        if (!reached(time, now)) continue;
        const [first] = prioritize(store, { scope: 'today', limit: 1 });
        const best = first || prioritize(store, { limit: 1 })[0];
        if (best) notify({ kind: 'priority', title: '🎯 Ta priorité maintenant', body: `${best.title}${best.reasons?.length ? ` (${best.reasons.slice(0, 2).join(', ')})` : ''}`, task_id: best.id, dedupe: `priority:${day}:${time}` });
      }
    }

    // 5. Fin d'une session focus : on arrête le minuteur et on propose une pause.
    const running = store.runningTimer();
    if (running?.kind === 'focus' && running.planned_minutes && running.remaining_seconds === 0) {
      store.stopTimer();
      lastBreakAt = Date.now();
      notify({ kind: 'focus', title: '✅ Session focus terminée', body: `${running.planned_minutes} min sur ${running.task_title || running.project_title || running.area_title || 'ta tâche'}. Pause de ${s.short_break_minutes || 5} min : lève-toi, bois de l'eau.`, dedupe: `focus:${running.id}`, sound: 'Hero' });
    }

    // 6. Rappel de pause après X minutes de travail continu (minuteur ou capteur d'activité).
    if (active && s.break_after_minutes > 0) {
      const workedMin = continuousWorkMinutes(store, s, running, now);
      const sinceBreak = (Date.now() - lastBreakAt) / 60000;
      if (workedMin >= s.break_after_minutes && sinceBreak >= s.break_after_minutes) {
        lastBreakAt = Date.now();
        notify({ kind: 'break', title: '🌿 Petite pause ?', body: `Tu travailles depuis ${Math.round(workedMin)} min. Cinq minutes loin de l'écran, ça recharge.`, dedupe: `break:${day}:${Math.floor(Date.now() / 60000)}`, sound: 'Purr' });
      }
    }

    // 7. Bilan du soir : préparé par l'IA en arrière-plan, puis notification avec la citation du soir.
    if (s.daily_report_time && reached(s.daily_report_time, now)) {
      if (s.ai_enabled && !latestReport(store, { day, kind: 'evening' })) {
        try {
          generateReport(store, { kind: 'evening' });
        } catch {}
      }
      const r = dailyReport(store, { date: day });
      const q = quoteOfDay(day, 'evening');
      notify({ kind: 'report', title: `🌙 Ta journée : ${r.score}/100`, body: `${r.completed.length} tâche(s) terminée(s), ${r.time.total} suivies. « ${q.text} »`, dedupe: `report:${day}` });
    }
  }

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => {
        try {
          tick();
        } catch (e) {
          console.error('Notifications :', e.message);
        }
      }, intervalMs);
      timer.unref?.();
      setTimeout(() => {
        try {
          tick();
        } catch {}
      }, 3000).unref?.();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    tick,
    notify,
    onNotification(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    breakTaken() {
      lastBreakAt = Date.now();
    },
  };
}

// Minutes de travail continu : minuteur en cours, sinon minutes actives consécutives du capteur.
function continuousWorkMinutes(store, s, running, now) {
  if (running && running.kind !== 'focus') return running.elapsed_seconds / 60;
  if (!s.activity_sensor) return 0;
  const rows = store.activityForDay(store.today());
  let n = 0;
  let expected = new Date(now);
  expected.setSeconds(0, 0);
  for (let i = rows.length - 1; i >= 0; i--) {
    const m = new Date(rows[i].minute);
    if (expected - m > 2 * 60000) break; // trou dans les mesures = pause
    if (rows[i].idle) break;
    n++;
    expected = m;
  }
  return n;
}

export const _internals = { inQuietHours, reached, continuousWorkMinutes };
