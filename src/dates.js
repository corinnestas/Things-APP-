// Petites fonctions de dates en heure locale (format YYYY-MM-DD).

export function isoDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function today() {
  return process.env.ORDO_TODAY || isoDate();
}

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function addMonths(s, n) {
  const d = parseDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoDate(d);
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

export function isIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// Interprète une date « humaine » : today, tomorrow, aujourd'hui, demain, lundi, +3, 2026-12-01…
export function resolveDay(input, ref = today()) {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase();
  if (!s) return null;
  if (isIsoDate(s)) return s;
  if (['today', "aujourd'hui", 'aujourdhui', 'auj'].includes(s)) return ref;
  if (['tomorrow', 'demain'].includes(s)) return addDays(ref, 1);
  if (['après-demain', 'apres-demain'].includes(s)) return addDays(ref, 2);
  if (['yesterday', 'hier'].includes(s)) return addDays(ref, -1);
  const plus = s.match(/^([+-])(\d+)\s*(j|d|jours?|days?|s|w|semaines?|weeks?)?$/);
  if (plus) {
    const n = Number(plus[2]) * (plus[1] === '-' ? -1 : 1);
    const unit = plus[3] || 'j';
    return addDays(ref, /^(s|w)/.test(unit) ? n * 7 : n);
  }
  const en = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  let idx = WEEKDAYS.indexOf(s);
  if (idx < 0) idx = en.indexOf(s);
  if (idx >= 0) {
    const cur = parseDate(ref).getDay();
    let diff = (idx - cur + 7) % 7;
    if (diff === 0) diff = 7;
    return addDays(ref, diff);
  }
  const fr = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (fr) {
    let year = fr[3] ? Number(fr[3]) : parseDate(ref).getFullYear();
    if (year < 100) year += 2000;
    const candidate = isoDate(new Date(year, Number(fr[2]) - 1, Number(fr[1])));
    if (!fr[3] && candidate < ref) return isoDate(new Date(year + 1, Number(fr[2]) - 1, Number(fr[1])));
    return candidate;
  }
  throw new Error(`Date non reconnue : « ${input} » (exemples : today, demain, lundi, +3, 2026-12-01)`);
}
