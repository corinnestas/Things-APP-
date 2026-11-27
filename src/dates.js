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

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const WEEKDAYS_PLAIN = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// Version tolérante pour le langage parlé (« dans 2 semaines », « le 3 décembre », « lundi prochain »…).
// Renvoie null au lieu de lever une erreur.
export function resolveDayLoose(input, ref = today()) {
  if (input == null) return null;
  let s = String(input)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(d'ici|d ici|avant|pour|le|la|au plus tard|des|dès)\s+/, '')
    .replace(/^(le|la)\s+/, '');
  if (!s) return null;
  if (isIsoDate(s)) return s;
  const direct = { 'aujourd hui': ref, "aujourd'hui": ref, aujourdhui: ref, 'ce soir': ref, ce_soir: ref, demain: addDays(ref, 1), 'demain soir': addDays(ref, 1), 'apres-demain': addDays(ref, 2), 'apres demain': addDays(ref, 2) };
  if (direct[s]) return direct[s];
  const dow = parseDate(ref).getDay();
  const nextWeekday = (idx, minDiff = 1) => {
    let diff = (idx - dow + 7) % 7;
    if (diff < minDiff) diff += 7;
    return addDays(ref, diff);
  };
  if (/^(la )?semaine prochaine$|^debut de semaine prochaine$/.test(s)) return nextWeekday(1);
  if (/^(fin de (la )?semaine|ce week-?end|cette semaine)$/.test(s)) return dow === 5 || dow === 6 ? ref : nextWeekday(5, 0);
  if (/^(le )?week-?end prochain$/.test(s)) return addDays(nextWeekday(6, 0), 7);
  if (/^fin du mois$/.test(s)) {
    const d = parseDate(ref);
    return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  }
  if (/^(le )?mois prochain$|^debut du mois prochain$/.test(s)) {
    const d = parseDate(ref);
    return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  }
  let m = s.match(/^dans (\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|dix|quinze) (jours?|semaines?|mois)$/);
  if (m) {
    const words = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, dix: 10, quinze: 15 };
    const n = Number(m[1]) || words[m[1]];
    if (m[2].startsWith('mois')) return addMonths(ref, n);
    return addDays(ref, m[2].startsWith('semaine') ? n * 7 : n);
  }
  m = s.match(/^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)( prochain| en huit)?( soir| matin)?$/);
  if (m) {
    const base = nextWeekday(WEEKDAYS_PLAIN.indexOf(m[1]));
    return m[2] === ' en huit' ? addDays(base, 7) : base;
  }
  m = s.match(/^(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) )?(\d{1,2}|1er|premier) (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: (\d{4}))?$/);
  if (m) {
    const day = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
    const month = MONTHS.indexOf(m[2]);
    const r = parseDate(ref);
    let year = m[3] ? Number(m[3]) : r.getFullYear();
    let cand = isoDate(new Date(year, month, day));
    if (!m[3] && cand < ref) cand = isoDate(new Date(year + 1, month, day));
    return cand;
  }
  try {
    return resolveDay(s.replace(/ (soir|matin)$/, ''), ref);
  } catch {
    return null;
  }
}

// Petit calendrier lisible pour aider un modèle de langage à convertir des dates sans calcul.
export function calendarLines(ref = today(), days = 14) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(ref, i);
    const wd = WEEKDAYS[parseDate(d).getDay()];
    const tag = i === 0 ? " (aujourd'hui)" : i === 1 ? ' (demain)' : '';
    out.push(`${wd} ${d.slice(8, 10)}/${d.slice(5, 7)} = ${d}${tag}`);
  }
  return out;
}

export function weekdayName(d) {
  return WEEKDAYS[parseDate(d).getDay()];
}
