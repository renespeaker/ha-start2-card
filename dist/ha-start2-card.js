/*
 * ha-start2-card – Startkarte fürs Wandpanel (Home Assistant).
 * Das, worauf die Familie morgens zuerst schaut: Losfahren, Pendeln, Wetter, Schule, KiTa,
 * Familienkalender, Ladestände und die Woche. Eine Datei, kein Build-Schritt.
 *
 * Entworfen auf 1280 × 1024 und als Ganzes auf die verfügbare Fläche skaliert. Aussehen, Kopfkarte
 * und Farben wie in den anderen Wall-Panel-Karten (siehe docs/design-system.md der Wetterkarte).
 */
const VERSION = '0.5.0';
const DESIGN_W = 1280;
const DESIGN_H = 1024;

const DEFAULTS = {
  theme: 'light', // light | dark | auto
  height: 'calc(100vh - var(--header-height, 56px))',
  weather: 'weather.forecast_home',
  sun: 'sun.sun',
  waste_calendar: '', // Kalender der Müllabfuhr
  warnings: 'auto', // NINA-Warnungen: 'auto' = Warn-Sensoren der NINA-Integration selbst finden, Liste von binary_sensor.x, false = aus
  rain_hint: 'Schirm, Jacke, Matschhose', // Hinweis bei deutlichem Regen (in Kopfkarte und Wetter)
  rain_min_mm: 1, // ab so viel Regen (mm in einer Stunde, nächste 12 Stunden) erscheint der Hinweis
  waste_reminder: '14:00', // ab dieser Uhrzeit am Vortag erinnert die Kopfkarte ans Rausstellen; false = aus
  waste_done: '', // Helfer input_datetime (nur Datum): Abholdatum, dessen Tonnen schon draußen stehen; Knopf „Steht draußen“
  waste: [], // [{ entity, name }] – Sensoren je Tonne, wenn es keinen Kalender gibt
  route: null, // { title, buffer, variants: [{ name, stops: [{ name, info, travel, usual, stay, arrive_by }] }] }
  map_link: 'auto', // Antippen der Karte: Pfad einer Ansicht (z. B. /dashboard-wand/verkehr), 'auto' = Ansicht mit der Verkehrskarte (traffic-card) suchen, '' = aus
  weather_link: 'auto', // Antippen von „Wetter heute“: Pfad einer Ansicht, 'auto' = Ansicht mit der Wetterkarte (ha-weather-card) suchen, '' = aus
  week_link: 'auto', // Antippen von „Diese Woche“: Pfad einer Ansicht, 'auto' = Ansicht mit der Kalender-Karte (ha-cal-card) in der Wochenansicht, '' = aus
  map_url: '', // Verkehrslage als eingebettete Seite (z. B. verkehr.nrw oder Waze), leer = keine Karte
  school: null, // { name, lessons: calendar.x, dates: calendar.y, days: 28, max: 4 }
  kita: null, // { name, calendar, days: 21, hide: [Wörter], routine: true } – routine: true blendet den Tagesablauf (wiederkehrende Termine) aus
  family: [], // [{ entity, name }] – Familienkalender, heute und morgen
  countdown: 'auto', // „Darauf freuen wir uns“: 'auto' = Ferien, Urlaub, Geburtstage aus den Familienkalendern und Schulterminen; false = aus; { calendars, words, items: [{ name, date }], max }
  batteries: [], // [{ entity, name }] – erscheinen nur, wenn ein Gerät unter 20 % ist; Geräte ohne Wert (nicht erreichbar) bleiben aus
  batteries_always: false, // true = Akkus immer zeigen
  shopping: 'auto', // To-do-Liste fürs Einkaufen (z. B. aus der Bring!-Integration): todo.x, 'auto' = selbst suchen, '' = aus
};
const LISTS = ['waste', 'family', 'batteries'];

const CONDITIONS = {
  'clear-night': 'Klar', cloudy: 'Bewölkt', exceptional: 'Ungewöhnlich', fog: 'Nebel', hail: 'Hagel',
  lightning: 'Gewitter', 'lightning-rainy': 'Gewitter mit Regen', partlycloudy: 'Teils bewölkt',
  pouring: 'Starkregen', rainy: 'Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', sunny: 'Sonnig',
  windy: 'Windig', 'windy-variant': 'Windig',
};
const WET_CONDITIONS = ['rainy', 'pouring', 'snowy', 'snowy-rainy', 'hail', 'lightning-rainy'];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const BAD_STATES = ['unavailable', 'unknown', ''];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ddmm = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / 86400000);
const fmtNum = (v, digits = 0) => (v == null || Number.isNaN(Number(v)) ? '–'
  : Number(v).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const num = (v) => { const n = Number(v); return v === null || v === undefined || v === '' || Number.isNaN(n) ? null : n; };

function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/** Kalendereintrag aus der HA-API in {title, note, start, end, allDay} umrechnen (lokale Zeit). */
function parseEvent(raw, cal = {}) {
  const part = (p) => {
    if (!p) return null;
    if (p.dateTime) return { d: new Date(p.dateTime), allDay: false };
    if (p.date) { const [y, m, dd] = p.date.split('-').map(Number); return { d: new Date(y, m - 1, dd), allDay: true }; }
    if (typeof p === 'string') return p.length <= 10 ? part({ date: p }) : part({ dateTime: p });
    return null;
  };
  const s = part(raw.start); const e = part(raw.end);
  if (!s) return null;
  return {
    title: raw.summary || '(ohne Titel)', note: raw.description || raw.location || '', start: s.d,
    end: e ? e.d : s.d, allDay: s.allDay, who: cal.name || '', recurring: !!(raw.rrule || raw.recurrence_id),
  };
}

/**
 * Tagesablauf aus einem Kalender entfernen (z. B. Freispiel, Mittagessen, Ruhezeit im KiTa-Kalender):
 * Termine mit Uhrzeit, die sich wiederholen oder deren Titel an mindestens 3 Tagen vorkommt,
 * dazu alles, was ein Wort aus `hide` im Titel trägt.
 */
function dropRoutine(events, hide = [], routine = true) {
  const words = (Array.isArray(hide) ? hide : [hide]).filter(Boolean).map((w) => String(w).toLowerCase());
  const days = new Map();
  for (const e of events) {
    if (e.allDay) continue;
    const key = e.title.trim().toLowerCase();
    if (!days.has(key)) days.set(key, new Set());
    days.get(key).add(+startOfDay(e.start));
  }
  return events.filter((e) => {
    const t = e.title.toLowerCase();
    if (words.some((w) => t.includes(w))) return false;
    if (!routine || e.allDay) return true;
    return !(e.recurring || days.get(t.trim()).size >= 3);
  });
}

/** Termine, die den Tag `day` berühren, ganztägige zuerst, dann nach Uhrzeit. */
function eventsForDay(events, day) {
  const from = startOfDay(day); const to = addDays(day, 1);
  return events
    .filter((e) => e.start < to && (e.end > from || (+e.end === +e.start && e.start >= from)))
    .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || a.title.localeCompare(b.title));
}

/** Stundenplan eines Tages: Stunden mit Uhrzeit, Beginn und Schluss. null, wenn keine Schule ist. */
function schoolDay(events, day) {
  const lessons = eventsForDay(events, day).filter((e) => !e.allDay).sort((a, b) => a.start - b.start);
  if (!lessons.length) return null;
  return { lessons, begin: lessons[0].start, end: new Date(Math.max(...lessons.map((l) => +l.end))) };
}

/** Wörter, die der Countdown in Kalendern sucht. Sie müssen am Wortende stehen: „Osterferien“ ja, „Ferienbetreuung“ nein. */
const COUNT_WORDS = ['ferien', 'urlaub', 'geburtstag'];
/** Termine, die nur mit dem Anlass zu tun haben (Geschenk kaufen, Urlaub buchen, letzter Tag vor den Ferien). */
const COUNT_SKIP = /anmeld|geschenk|einladung|buchen|planen|beantrag|einreichen|packen|letzter|erster|vor den|nach den/i;
const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const countKind = (title) => (/geburtstag/i.test(title) ? 'birthday' : /ferien(?![a-zäöüß])/i.test(title) ? 'holiday' : /urlaub|reise/i.test(title) ? 'travel' : 'other');

/** Datum eines festen Eintrags: „2027-07-25“ / „25.07.2027“ (einmalig) oder „07-25“ / „25.07.“ (jedes Jahr, das nächste ab heute). */
function countDate(value, now) {
  if (value instanceof Date) return Number.isNaN(+value) ? null : new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  const t = String(value ?? '').trim();
  let m = t.match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/);
  let y; let mo; let d;
  if (m) [y, mo, d] = [m[1], m[2], m[3]];
  else { m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/); if (!m) return null; [d, mo, y] = [m[1], m[2], m[3]]; }
  const make = (year) => { const x = new Date(year, Number(mo) - 1, Number(d)); return x.getMonth() === Number(mo) - 1 && x.getDate() === Number(d) ? x : null; };
  if (y) return make(Number(y));
  for (let i = 0; i <= 8; i++) { const x = make(now.getFullYear() + i); if (x && x >= startOfDay(now)) return x; } // bis 8 Jahre: 29. Februar
  return null;
}

/**
 * Die nächsten Anlässe zum Freuen, nach Datum sortiert: passende Kalendertermine und feste Einträge.
 * Ergebnis [{ title, kind, start, last, days }] – days = Nächte bis dahin, 0 = heute oder gerade dabei.
 */
function countdownList(events, items, now, words = [], max = 3) {
  const today = startOfDay(now);
  const re = new RegExp(`(?:${[...COUNT_WORDS, ...words].filter(Boolean).map(reEsc).join('|')})(?![a-zäöüß])`, 'i');
  const list = [];
  for (const e of events) {
    if (!re.test(e.title) || COUNT_SKIP.test(e.title)) continue;
    // Kürzel der Person vorn („C: “, „B, R: “) weglassen, außer es bliebe nur „Geburtstag“ übrig
    const short = e.title.replace(/^\s*[A-ZÄÖÜ](?:\s*,\s*[A-ZÄÖÜ])*:\s*/, '').trim();
    const title = /\s/.test(short) || countKind(short) === 'holiday' ? short : e.title.trim();
    list.push({ title, start: startOfDay(e.start), last: e.allDay ? addDays(e.end, e.end > e.start ? -1 : 0) : startOfDay(new Date(Math.max(+e.start, +e.end - 1))) });
  }
  for (const it of items) {
    const start = countDate(it && it.date, now);
    if (!start || !it.name) continue;
    const until = it.until ? countDate(it.until, start) : null;
    list.push({ title: String(it.name), start, last: until && until > start ? until : start });
  }
  const seen = new Set();
  return list
    .filter((e) => e.last >= today)
    .sort((a, b) => a.start - b.start || b.last - a.last)
    .map((e) => ({ ...e, kind: countKind(e.title), days: Math.max(0, dayDiff(e.start, today)) }))
    .filter((e) => {
      // Gleicher Titel (jährlicher Geburtstag, zwei Kalender) oder dieselben Ferien unter zwei Namen: nur einmal
      const keys = [e.title.toLowerCase(), ...(e.kind === 'holiday' ? [`holiday ${+e.start}`] : [])];
      const dup = keys.some((k) => seen.has(k)); keys.forEach((k) => seen.add(k));
      return !dup;
    })
    .slice(0, max);
}

/** Abstand in Tagen als Wort: heute, morgen, in 3 Tagen, in 2 Wochen. */
function untilWord(days) {
  if (days <= 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days < 14) return `in ${days} Tagen`;
  return `in ${Math.round(days / 7)} Wochen`;
}
const dayWord = (n) => (n === 0 ? 'heute' : n === 1 ? 'morgen' : n === 2 ? 'übermorgen' : `in ${n} Tagen`);

/**
 * Tage bis zur Abholung aus einem Müll-Sensor lesen: Attribut daysTo, eine Zahl, ein Datum
 * oder Text wie „morgen“ / „in 5 Tagen“. null, wenn sich nichts erkennen lässt.
 */
function wasteDays(state, attributes, now) {
  const today = startOfDay(now);
  const diff = (d) => Math.round((startOfDay(d) - today) / 86400000);
  const a = attributes && attributes.daysTo;
  if (a != null && a !== '' && Number.isFinite(Number(a))) return Number(a);
  const t = String(state ?? '').trim();
  if (/^\d{1,3}$/.test(t)) return Number(t);
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return diff(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) return diff(new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  if (/übermorgen/i.test(t)) return 2;
  if (/heute|today/i.test(t)) return 0;
  if (/morgen|tomorrow/i.test(t)) return 1;
  m = t.match(/in\s+(\d{1,3})\s+(tag|day)/i);
  if (m) return Number(m[1]);
  return null;
}

/**
 * Pendelroute durchrechnen.
 * stops[i].minutes = Fahrzeit vom vorigen Halt (null = unbekannt), .usual = übliche Fahrzeit,
 * .stay = Aufenthalt am Halt, .arrive_by = "HH:MM" (der erste Halt damit bestimmt die Abfahrt).
 */
function computeRoute(stops, now, buffer = 5) {
  const out = { depart: null, late: false, tomorrow: false, total: null, delay: 0, anchor: -1, complete: true, stops: [] };
  if (!stops.length) return out;
  const anchor = stops.findIndex((s, i) => i > 0 && /^\d{1,2}:\d{2}$/.test(s.arrive_by || ''));
  let depart = new Date(now);
  if (anchor > 0) {
    let before = 0; let known = true;
    for (let i = 1; i <= anchor; i++) {
      if (stops[i].minutes == null) known = false; else before += stops[i].minutes;
      if (i < anchor) before += stops[i].stay || 0;
    }
    if (known) {
      const [h, m] = stops[anchor].arrive_by.split(':').map(Number);
      const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
      const planned = new Date(deadline.getTime() - (before + buffer) * 60000);
      if (now >= deadline) { depart = new Date(planned.getTime() + 86400000); out.tomorrow = true; } // heute vorbei: Plan für morgen
      else if (now > planned) out.late = true; // Abfahrtszeit verpasst: ab jetzt rechnen
      else depart = planned;
      out.anchor = anchor;
    }
  }
  out.depart = depart;
  let t = depart.getTime(); let ok = true; let total = 0;
  stops.forEach((s, i) => {
    if (i > 0) {
      if (s.minutes == null) ok = false;
      else { t += s.minutes * 60000; total += s.minutes; if (s.usual != null && s.minutes > s.usual) out.delay += s.minutes - s.usual; }
    }
    const diff = s.usual != null && s.minutes != null ? s.minutes - s.usual : null;
    out.stops.push({ ...s, eta: ok ? new Date(t) : null, diff, slow: diff != null ? Math.max(0, diff) : 0 });
    if (ok && s.stay && i > 0 && i < stops.length - 1) { t += s.stay * 60000; total += s.stay; }
  });
  out.complete = ok; out.total = ok ? total : null;
  out.delay = Math.round(out.delay);
  return out;
}

/** Zustand einer Strecke: good (frei), warn (zäh, ab 3 min), bad (Stau, ab 10 min), none (kein Vergleich). */
function legState(diff) {
  if (diff == null) return 'none';
  if (diff >= 10) return 'bad';
  if (diff >= 3) return 'warn';
  return 'good';
}

/** Batteriestand → Zustand. */
const batteryState = (v) => (v == null ? 'none' : v < 20 ? 'bad' : v < 50 ? 'warn' : 'good');

// ---------- Wetter: dieselbe Aussage und dieselben Symbole wie ha-weather-card ----------

const WET_HOURLY_MM = 0.1;
function normHourly(hourly) {
  return (hourly || [])
    .map((h) => ({ t: new Date(h.datetime).getTime(), mm: Number(h.precipitation) || 0, cond: h.condition, temp: num(h.temperature), prob: num(h.precipitation_probability) }))
    .filter((h) => !Number.isNaN(h.t))
    .sort((a, b) => a.t - b.t);
}
function precipWord(cond) {
  if (cond === 'snowy') return 'Schnee';
  if (cond === 'snowy-rainy') return 'Schneeregen';
  if (cond === 'hail') return 'Hagel';
  return 'Regen';
}
const isWet = (h) => h.mm >= WET_HOURLY_MM || (h.mm === 0 && h.prob != null && h.prob >= 50 && WET_CONDITIONS.includes(h.cond));

/** Aussagesatz fürs Wetter aus der Stundenvorhersage (wie ha-weather-card, ohne Radar). */
function weatherHeadline(now, hourly, conditionNow) {
  const t0 = now.getTime();
  const hrs = normHourly(hourly);
  const current = hrs.find((h) => h.t <= t0 && h.t + 3600000 > t0);
  const later = hrs.filter((h) => h.t > t0 && h.t <= t0 + 24 * 3600000);
  const wetNow = current ? isWet(current) || WET_CONDITIONS.includes(conditionNow) : WET_CONDITIONS.includes(conditionNow);
  if (wetNow) {
    const word = precipWord(current ? current.cond : conditionNow);
    const dry = later.find((h) => !isWet(h));
    return dry ? `${word} bis ca. ${hhmm(new Date(dry.t))}, danach trocken` : `${word} hält an`;
  }
  const wet = later.find(isWet);
  if (wet) return `${precipWord(wet.cond)} ab ca. ${new Date(wet.t).getHours()} Uhr, bis dahin trocken`;
  return now.getHours() < 15 ? 'Heute trocken' : 'Trocken bis morgen';
}

/** Schirm nötig, wenn es in den nächsten 12 Stunden regnet oder Regen sehr wahrscheinlich ist (ab 60 %). */
/** Starker Niederschlag laut aktuellem Zustand (Nieselregen und leichter Regen zählen nicht). */
const HEAVY_CONDITIONS = ['pouring', 'hail', 'lightning-rainy'];

/**
 * Schirm nötig? Nur bei deutlichem Regen in den nächsten 12 Stunden: eine Stunde mit mindestens `minMm` mm
 * (Standard 1 mm), Starkregen/Hagel/Gewitter oder sehr sicherem Regen (ab 80 % und mindestens 0,5 mm).
 */
function needUmbrella(now, hourly, minMm = 1) {
  const t0 = now.getTime();
  return normHourly(hourly).some((h) => h.t + 3600000 > t0 && h.t <= t0 + 12 * 3600000
    && (h.mm >= minMm || HEAVY_CONDITIONS.includes(h.cond) || (h.prob != null && h.prob >= 80 && h.mm >= 0.5)));
}

const CLOUD = 'M18 50h30a11 11 0 0 0 1-22 15 15 0 0 0-29-3 12.5 12.5 0 0 0-2 25z';
const sunG = (cx, cy, r) => {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const p = (k) => [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k].map((v) => v.toFixed(1)).join(' ');
    return `M${p(1.45)}L${p(1.95)}`;
  }).join('');
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--sun)"/><path d="${rays}" stroke="var(--sun)" stroke-width="${(r / 3.4).toFixed(1)}" stroke-linecap="round"/>`;
};
const moonG = (cx, cy, r) => `<path d="M${cx + r * 0.35} ${cy - r}a${r} ${r} 0 1 0 ${r * 0.65} ${r * 1.55}A${r * 0.85} ${r * 0.85} 0 0 1 ${cx + r * 0.35} ${cy - r}z" fill="var(--moon)"/>`;
const cloudG = (dark, dy = 0) => `<path d="${CLOUD}" transform="translate(0 ${dy})" fill="var(${dark ? '--cloud-dark' : '--cloud'})"/>`;
const drops = (n) => (n === 3 ? [22, 33, 44] : [18, 26, 34, 42, 50]).map((x) => `<path d="M${x} 48l-3 9" stroke="var(--rain)" stroke-width="3.2" stroke-linecap="round"/>`).join('');
const flakes = (xs) => xs.map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 57 : 52}" r="2.8" fill="var(--snow)" stroke="var(--cloud-dark)" stroke-width=".8"/>`).join('');
const bolt = '<path d="M34 40l-7 12h6l-3 10 10-14h-6l4-8z" fill="var(--sun)"/>';

/** Wettersymbol, gleiche Zeichnung wie in ha-weather-card. */
function wxIcon(cond, size = 48) {
  let g;
  switch (cond) {
    case 'sunny': g = sunG(32, 32, 12); break;
    case 'clear-night': g = moonG(30, 32, 16); break;
    case 'partlycloudy': g = `${sunG(24, 24, 9)}${cloudG(false, 6)}`; break;
    case 'cloudy': g = `<path d="${CLOUD}" transform="translate(8 -8) scale(.8)" fill="var(--cloud-dark)"/>${cloudG(false, 4)}`; break;
    case 'rainy': g = `${cloudG(true, -6)}${drops(3)}`; break;
    case 'pouring': g = `${cloudG(true, -6)}${drops(5)}`; break;
    case 'snowy': g = `${cloudG(false, -6)}${flakes([22, 33, 44])}`; break;
    case 'snowy-rainy': g = `${cloudG(true, -6)}<path d="M24 48l-3 9M44 48l-3 9" stroke="var(--rain)" stroke-width="3.2" stroke-linecap="round"/>${flakes([33])}`; break;
    case 'hail': g = `${cloudG(true, -6)}${[22, 33, 44].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 56 : 52}" r="3" fill="var(--snow)" stroke="var(--rain)" stroke-width="1.4"/>`).join('')}`; break;
    case 'lightning': g = `${cloudG(true, -6)}${bolt}`; break;
    case 'lightning-rainy': g = `${cloudG(true, -6)}${bolt}<path d="M20 48l-3 9M47 48l-3 9" stroke="var(--rain)" stroke-width="3.2" stroke-linecap="round"/>`; break;
    case 'fog': g = `${cloudG(false, -8)}<path d="M14 48h36M20 55h30" stroke="var(--cloud-dark)" stroke-width="3.4" stroke-linecap="round"/>`; break;
    case 'windy':
    case 'windy-variant': g = '<path d="M8 26h30a7 7 0 1 0-7-7M8 36h40a7 7 0 1 1-7 7M8 46h22" fill="none" stroke="var(--cloud-dark)" stroke-width="4" stroke-linecap="round"/>'; break;
    case 'exceptional': g = '<path d="M32 10l24 42H8z" fill="var(--accent)"/><path d="M32 26v12M32 44v1" stroke="#0F1418" stroke-width="4" stroke-linecap="round"/>'; break;
    default: g = cloudG(false, 0);
  }
  return `<svg class="wx" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${g}</svg>`;
}

// Farbe zu einer Temperatur, für die Temperaturkurve (wie ha-weather-card).
const TSTOPS = [[-10, [76, 126, 243]], [0, [108, 182, 255]], [8, [95, 196, 170]], [16, [242, 181, 68]], [25, [240, 138, 60]], [35, [214, 69, 69]]];
function tempColor(t) {
  const v = Number(t);
  if (Number.isNaN(v)) return 'rgb(150,160,170)';
  if (v <= TSTOPS[0][0]) return `rgb(${TSTOPS[0][1].join(',')})`;
  for (let i = 1; i < TSTOPS.length; i++) {
    const [t1, c1] = TSTOPS[i]; const [t0, c0] = TSTOPS[i - 1];
    if (v <= t1) { const k = (v - t0) / (t1 - t0); return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * k)).join(',')})`; }
  }
  return `rgb(${TSTOPS[TSTOPS.length - 1][1].join(',')})`;
}

// Glatte Kurve durch Punkte (Catmull-Rom als Bézier).
function smooth(pts) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

// ---------- Aussehen ----------

const STYLE = `
:host{display:block;position:relative;overflow:hidden;box-sizing:border-box;font-family:Inter,Roboto,system-ui,sans-serif;background:var(--bg);
  --bg:#F2F4F6;--card:#FFFFFF;--inner:#EEF1F4;--line:#D9DFE5;--text:#16202A;--muted:#55626E;--border:#B5C0CA;
  --accent:#F2B544;--accent-soft:#FFF4D6;--accent-text:#8A5800;--on-accent:#0F1418;--good:#1E9E7A;--good-soft:rgba(30,158,122,.14);--good-text:#126B53;
  --warn:#C98A00;--bad:#D64545;--bad-soft:#FDE7E7;--bad-text:#B42F2F;
  --rain:#3D8FE6;--rain-text:#2A73C2;--temp:#E07B39;--sun:#F2B544;--moon:#B9C3CD;--cloud:#CBD3DB;--cloud-dark:#97A4B1;--snow:#FFFFFF;--map:#E6EBEF}
:host([data-theme="dark"]){--bg:#0F1418;--card:#182028;--inner:#1F2933;--line:#26313B;--text:#E8EEF2;--muted:#9AA8B4;--border:#33414D;
  --accent-soft:#3A2F12;--accent-text:#F2B544;--good:#5FD4B1;--good-soft:rgba(95,212,177,.16);--good-text:#5FD4B1;--warn:#F2B544;--bad:#FF6B6B;--bad-soft:rgba(255,107,107,.16);--bad-text:#FF8A8A;
  --rain:#6CB6FF;--rain-text:#6CB6FF;--temp:#FF9F5A;--moon:#E8EEF2;--cloud:#8896A3;--cloud-dark:#5E6B77;--snow:#E8EEF2;--map:#141B21}
*{box-sizing:border-box}
.stage{position:absolute;left:0;top:0;width:${DESIGN_W}px;height:${DESIGN_H}px;transform-origin:0 0;padding:16px;display:flex;flex-direction:column;gap:12px;
  background:var(--bg);color:var(--text);font-size:13px;line-height:1.3}
.card{background:var(--card);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;overflow:hidden}
h2{margin:0;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hd{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px;min-width:0}
.hd .mu{font-size:12px;white-space:nowrap}
.mu{color:var(--muted)}
.num{font-weight:700;font-variant-numeric:tabular-nums}
.cut{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mq{display:block;min-width:0;overflow:hidden;white-space:nowrap}
.mqi{display:inline-block;padding-right:6px}
.mq.run .mqi{animation:mq var(--mqd,8s) ease-in-out infinite alternate}
@keyframes mq{0%,12%{transform:translateX(0)}88%,100%{transform:translateX(var(--mqx,0))}}
@media (prefers-reduced-motion:reduce){.mq.run .mqi{animation:none}.mq{text-overflow:ellipsis}}
.grow{flex:1;min-height:0}
.row{display:flex;align-items:center;gap:12px;min-width:0}
.msg{flex:1;display:flex;align-items:center;justify-content:center;color:var(--muted);text-align:center}
.chip{display:inline-flex;align-items:center;flex:none;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;background:var(--inner);color:var(--muted)}
.chip.warn{background:var(--accent-soft);color:var(--accent-text)}
.chip.good{background:var(--good-soft);color:var(--good-text)}
.chip.bad{background:var(--bad-soft);color:var(--bad-text)}
.chip.rain{background:rgba(61,143,230,.14);color:var(--rain-text);font-size:14px;padding:6px 14px}
.chip.big{font-size:14px;padding:6px 14px}
.chip.plain{background:var(--card);color:var(--text)}
.hint{color:var(--bad)}
/* Kopfkarte: überall gleich – 112 px, 64-px-Zeichen, Titel 30 px, Unterzeile 14 px, rechts ein Feld in --inner */
#top{height:112px;flex:none;flex-direction:row;align-items:center;gap:20px;padding:0 20px}
.sign{width:64px;height:64px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex:none;background:var(--inner);color:var(--muted)}
.sign.good{background:var(--good-soft);color:var(--good)}
.sign.warn{background:var(--accent-soft);color:var(--warn)}
.sign.bad{background:var(--bad-soft);color:var(--bad)}
.ttl{font-size:30px;font-weight:800;letter-spacing:-.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ttl.warnttl{font-size:23px;line-height:1.15;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2} /* Warntexte sind lang: zwei Zeilen statt abgeschnitten */
.subl{font-size:14px;color:var(--muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.field{height:80px;flex:none;background:var(--inner);border-radius:12px;padding:0 18px;display:flex;align-items:center;gap:18px}
.field .vr{width:1px;align-self:stretch;margin:14px 0;background:var(--line)}
.field .big{font-size:20px;font-weight:800;margin-top:4px;white-space:nowrap}
.field .clock{font-size:30px;font-weight:800;line-height:1.05;margin-top:2px;font-variant-numeric:tabular-nums}
.field h2.warn{color:var(--accent-text)}
.field h2.good{color:var(--good-text)}
.outbtn{flex:none;height:56px;padding:0 24px;border:0;border-radius:14px;background:var(--accent);color:var(--on-accent);font:inherit;font-size:18px;font-weight:700;white-space:nowrap;cursor:pointer}
.wrow .outbtn{height:44px;padding:0 16px;font-size:15px}
.outbtn.on{background:var(--inner);color:var(--text)}
.ov{position:absolute;inset:0;background:rgba(10,15,20,.45);display:flex;align-items:center;justify-content:center;z-index:5}
.ov[hidden]{display:none}
.ovbox{width:640px;max-height:860px;background:var(--card);border-radius:16px;padding:18px 20px;display:flex;flex-direction:column;gap:10px;box-shadow:0 12px 40px rgba(0,0,0,.25)}
.wlist{display:flex;flex-direction:column;overflow:auto;min-height:0}
.wrow{display:flex;align-items:center;gap:14px;padding:8px 4px;border-bottom:1px solid var(--line)}
.wrow:last-child{border-bottom:0}
.wrow .wi{width:40px;height:40px;flex:none;border-radius:10px;background:var(--inner);display:flex;align-items:center;justify-content:center;color:var(--text)}
.wrow.soon .wi{background:var(--accent-soft);color:var(--accent-text)}
.wrow .wi[style*="background"]{box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
.wrow .wd{width:96px;flex:none;font-size:15px;font-variant-numeric:tabular-nums;color:var(--muted)}
.wrow .wd b{color:var(--text);font-weight:700}
.wrow .wn{flex:1;font-size:17px;font-weight:600}
.field h2.bad{color:var(--bad-text)}
/* Pendeln */
#route{height:196px;flex:none;gap:10px}
.prow{display:flex;gap:12px;flex:1;min-height:0}
.legs{display:grid;gap:12px;flex:1;min-width:0}
.leg{background:var(--inner);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;min-width:0}
.leg .nm{font-size:15px;font-weight:600}
.leg .who{font-size:12px;color:var(--muted)}
.leg .min{font-size:34px;font-weight:800;letter-spacing:-1px;font-variant-numeric:tabular-nums}
.leg .sub{font-size:13px;color:var(--muted)}
.map{width:230px;flex:none;position:relative;border-radius:10px;overflow:hidden;background:var(--map)}
.map iframe{position:absolute;left:0;top:0;width:200%;height:200%;border:0;transform:scale(.5);transform-origin:0 0;pointer-events:none}
.map .tag{position:absolute;padding:2px 8px;border-radius:999px;background:var(--card);font-size:11px;font-weight:700;color:var(--text)}
button{font:inherit;cursor:pointer;color:var(--text);background:transparent;border:1px solid var(--border);border-radius:10px}
button.tab{height:28px;padding:0 12px;border-radius:999px;font-weight:600;font-size:12px}
button.tab.on{border-color:var(--text);background:var(--text);color:var(--card)}
button:active{opacity:.7}
/* Mitte */
.mid{display:flex;gap:12px;flex:1;min-height:0}
.lcol{width:360px;flex:none;display:flex;flex-direction:column;gap:12px;min-height:0}
.rcol{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px;min-height:0}
#weather{height:288px;flex:none}
.hero{display:flex;align-items:center;gap:12px}
.temp{font-size:52px;font-weight:700;letter-spacing:-2px;line-height:.95;font-variant-numeric:tabular-nums;white-space:nowrap}
.temp small{font-size:24px;letter-spacing:0;vertical-align:top;margin-left:2px}
.hero .vr{align-self:stretch;width:1px;background:var(--line);flex:none}
.hl{font-size:18px;font-weight:700;line-height:1.15;letter-spacing:-.3px}
svg.ch{display:block;width:100%;flex:1;min-height:0;overflow:visible}
svg.ch text{font-family:inherit;font-size:11px;fill:var(--muted)}
svg.ch .t{fill:var(--text);font-weight:700;font-size:13px}
svg.ch .p{fill:var(--rain-text);font-weight:700}
.list .it{display:flex;gap:12px;align-items:center;min-height:34px;border-bottom:1px solid var(--line)}
.list .tm{width:46px;flex:none;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}
.list .ti{flex:1;min-width:0;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.list h2{margin-top:4px}
#school{flex:1}
.tt{display:grid;gap:8px;flex:none}
.lesson{background:var(--inner);border-radius:8px;padding:5px 9px;min-width:0;display:flex;flex-direction:column;gap:1px}
.lesson.warn{background:var(--accent-soft)}
.lesson .t{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.nr{width:18px;height:18px;border-radius:5px;background:var(--card);color:var(--muted);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex:none}
.lesson.warn .nr{color:var(--accent-text)}
.lesson .f{display:flex;align-items:center;gap:6px;min-width:0;font-size:15px;font-weight:700;white-space:nowrap}
.lesson .note{font-size:11px;font-weight:700;color:var(--accent-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dates{flex:1;min-width:0;display:flex;flex-direction:column}
.dates.two{flex:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px}
.date{display:flex;gap:10px;align-items:center;height:45px;border-bottom:1px solid var(--line);flex:none}
.cal{width:34px;height:34px;border-radius:8px;background:var(--inner);display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none}
.cal span{font-size:9px;font-weight:700;color:var(--muted);line-height:1}
.cal b{font-size:14px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
.date .ti{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.date .su{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* Countdown */
#countdown{flex:none;padding:10px 14px 12px;gap:6px}
#countdown .hd{min-height:18px}
.cds{display:grid;gap:10px}
.cd{background:var(--inner);border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:12px;min-width:0;height:72px}
.cd .tx{min-width:0;flex:1}
.cd .ci{color:var(--muted);display:flex;flex:none}
.cd .big{font-size:38px;font-weight:800;letter-spacing:-1.5px;line-height:1;font-variant-numeric:tabular-nums;flex:none}
.cd .n{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd .u{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.cd:not(.sleep){gap:10px}
.cd:not(.sleep) .n{line-height:1.15;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;hyphens:auto} /* lange Namen: zwei Zeilen */
.cd:not(.sleep):not(.now) .ci svg{width:26px;height:26px}
.cd.soon{background:var(--accent-soft)}
.cd.soon .ci{color:var(--accent-text)}
.cd.soon .u{color:var(--accent-text);font-weight:600}
.cd .dots{display:flex;gap:4px;margin-top:6px}
.cd .dots i{width:10px;height:10px;border-radius:50%;background:var(--accent);flex:none}
.cd.now{background:var(--accent);color:var(--on-accent)}
.cd.now .ci,.cd.now .u{color:var(--on-accent)}
.cd.now .n{font-size:17px;font-weight:800;letter-spacing:-.3px}
#kita{flex:1;gap:4px}
#kita .tm{width:62px;font-size:13px}
.brow{height:100px;flex:none;display:flex;gap:12px}
#batteries{width:340px;flex:none;gap:4px}
#shopping{flex:1;min-width:0;gap:4px}
#shopping .items{font-size:14px;font-weight:600;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 24px}
.bat{display:flex;align-items:center;gap:6px;height:22px;min-width:0}
.bat .n{font-size:13px;font-weight:600;width:70px;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meter{flex:1;height:6px;border-radius:3px;background:var(--inner);overflow:hidden}
.meter i{display:block;height:100%;border-radius:4px}
.bat .v{width:38px;text-align:right;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums;flex:none}
/* Woche */
#week{height:126px;flex:none}
.days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;flex:1;min-height:0}
.day{border-radius:10px;padding:8px 12px;background:var(--inner);border:2px solid transparent;display:flex;flex-direction:column;gap:2px;min-width:0}
.day.today{background:var(--accent-soft);border-color:var(--accent)}
.day b{font-size:13px}
.day .s{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.day .e{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

const ICON_CAR = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17h14v-5l-2-5H7l-2 5z"/><path d="M5 12h14"/><circle cx="8" cy="15" r="1"/><circle cx="16" cy="15" r="1"/><path d="M6 17v2M18 17v2"/></svg>';
const ICON_BIN = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>';
const SVG = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON_TREE_S = SVG('<path d="M12 2l5 7h-3l4 6h-3l3 4H6l3-4H6l4-6H7z"/><path d="M12 19v3"/>');
const ICON_HAZARD_S = SVG('<path d="M12 3l9 16H3z"/><path d="M12 9v5M12 17v.5"/>');
const ICON_TRUCK_S = SVG('<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>');
const ICON_BIN_S = SVG('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>');
/** Tonnenfarben (Renés Tonnen), nur im Müll-Fenster als Hintergrund des Tonnen-Symbols. Übrige Sorten neutral. */
const WASTE_COLORS = [
  [/gelb|wertstoff|verpack|lvp|plastik/i, '#B8860B'],
  [/bio|grün|gruen|kompost|garten|laub|weihnacht|tannen|baum/i, '#2F5D34'],
  [/papier|pappe|karton|blau/i, '#1F3A6E'],
  [/schadstoff|problem|sondermüll|sondermuell|sperr/i, '#C2410C'],
  [/rest/i, '#1E2226'],
];
const wasteColor = (name) => { const m = WASTE_COLORS.find(([re]) => re.test(name)); return m ? `background:${m[1]};color:#FFFFFF` : ''; };
const ICON_UMBRELLA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" style="margin-right:6px"><path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 12v7a2 2 0 0 0 4 0"/></svg>';
const ICON_WARN = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>';
const ICON_WARN_S = ICON_WARN.replace('width="34" height="34"', 'width="16" height="16" style="margin-right:6px;flex:none"');
const ICON_SUN = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

const COUNT_ICONS = {
  birthday: '<path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z"/><path d="M4 15.5c1.3 1.2 2.7 1.2 4 0s2.7-1.2 4 0 2.7 1.2 4 0 2.7-1.2 4 0"/><path d="M8 11V8M12 11V8M16 11V8M8 5v.01M12 5v.01M16 5v.01"/>',
  holiday: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  travel: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M8 8v12M16 8v12"/>',
  other: '<path d="M12 3l2.7 5.600 6.100.8-4.500 4.200 1.100 6.100L12 16.800l-5.400 2.900 1.100-6.100L3.200 9.400l6.100-.8z"/>',
};

/** Kartentypen, nach denen link: 'auto' sucht. */
const LINK_TYPES = { map: /(^|:)(ha-)?traffic-card$/, weather: /(^|:)ha-weather-card$/, week: /(^|:)ha-cal-card$/ };

class HaStart2Card extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._cal = {}; // Kalenderdaten je Bereich: null = lädt, 'missing' | 'error', sonst Liste
    this._hourly = null;
    this._sig = {};
    this._timers = [];
    this._unsubs = [];
    this._variant = 0;
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
  }

  static getStubConfig() { return {}; }

  setConfig(config) {
    if (config && typeof config !== 'object') throw new Error('Ungültige Konfiguration');
    const c = { ...DEFAULTS, ...(config || {}) };
    for (const k of LISTS) if (!Array.isArray(c[k])) throw new Error(`"${k}" muss eine Liste sein`);
    if (c.route) {
      if (!Array.isArray(c.route.variants) || !c.route.variants.length) throw new Error('"route.variants" muss eine Liste mit mindestens einem Eintrag sein');
      for (const v of c.route.variants) if (!Array.isArray(v.stops) || v.stops.length < 2) throw new Error('Jede Routen-Variante braucht mindestens zwei Halte unter "stops"');
    }
    if (c.school && typeof c.school !== 'object') throw new Error('"school" muss ein Block mit lessons und dates sein');
    if (c.kita && typeof c.kita !== 'object') throw new Error('"kita" muss ein Block mit calendar sein');
    if (c.countdown && c.countdown !== 'auto' && c.countdown !== true) {
      if (typeof c.countdown !== 'object' || Array.isArray(c.countdown)) throw new Error('"countdown" muss auto, false oder ein Block mit calendars, words, items sein');
      for (const k of ['calendars', 'words', 'items']) if (c.countdown[k] != null && !Array.isArray(c.countdown[k])) throw new Error(`"countdown.${k}" muss eine Liste sein`);
      for (const it of c.countdown.items || []) if (!it || !it.name || !countDate(it.date, new Date())) throw new Error('Jeder Eintrag unter "countdown.items" braucht name und date (2027-07-25 oder jedes Jahr 25.07.)');
    }
    c.family = c.family.map((f) => (typeof f === 'string' ? { entity: f } : f));
    this._config = c;
    this._built = false; this._sig = {}; this._countAt = 0; this._tight = false;
    try { this._variant = Number(localStorage.getItem('ha-start2-card.variant')) || 0; } catch (err) { this._variant = 0; }
    if (!c.route || this._variant >= c.route.variants.length) this._variant = 0;
    if (this._hass) this._update();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._config) return;
    this._update();
    if (first && this.isConnected) this._start();
    else this._watchShopping();
  }

  /** Einkaufsliste neu laden, sobald sich ihr Zustand (Anzahl offener Einträge) ändert. */
  _watchShopping() {
    const ent = this._shoppingEntity(); const st = this._state(ent);
    const sig = st ? `${ent}:${st.state}` : '';
    if (sig === this._shopSig) return;
    const had = this._shopSig !== undefined;
    this._shopSig = sig;
    if (!had || !st || !this._hass.callWS) return;
    this._hass.callWS({ type: 'todo/item/list', entity_id: ent })
      .then((r) => { this._shop = (r && r.items ? r.items : []).filter((i) => i.status !== 'completed').map((i) => i.summary); this._renderShopping(); })
      .catch(() => { this._shop = 'error'; this._renderShopping(); });
  }

  getCardSize() { return 12; }

  connectedCallback() {
    if (typeof ResizeObserver !== 'undefined' && !this._ro) {
      this._ro = new ResizeObserver(() => this._fit());
      this._ro.observe(this);
    }
    if (this._hass && this._config) this._start();
  }

  disconnectedCallback() {
    this._timers.forEach(clearInterval); this._timers = [];
    this._unsubs.forEach((p) => p.then((u) => u && u()).catch(() => {})); this._unsubs = [];
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    this._started = false;
  }

  _start() {
    if (this._started) return;
    this._started = true;
    this._timers.push(setInterval(() => this._tick(), 10000));
    this._timers.push(setInterval(() => this._loadAll(), 5 * 60000));
    this._loadAll(); this._subscribeForecast();
    this._fit();
  }

  /** Die Entwurfsfläche als Ganzes auf die verfügbare Größe skalieren und mittig setzen. */
  _fit() {
    const stage = this.shadowRoot.querySelector('.stage');
    if (!stage) return;
    const w = this.clientWidth; const h = this.clientHeight;
    if (!w || !h) return;
    const k = Math.min(w / DESIGN_W, h / DESIGN_H);
    stage.style.transform = `translate(${Math.max(0, (w - DESIGN_W * k) / 2)}px, ${Math.max(0, (h - DESIGN_H * k) / 2)}px) scale(${k})`;
  }

  // ---------- Daten ----------

  /** Ein Kalender für einen Zeitraum; Ergebnis Liste, 'missing' oder 'error'. */
  async _fetchCal(entity, from, to, meta = {}) {
    const hass = this._hass;
    if (!entity) return [];
    if (!hass.states[entity]) return 'missing';
    try {
      const raw = await hass.callApi('GET', `calendars/${entity}?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`);
      return (raw || []).map((e) => parseEvent(e, meta)).filter(Boolean);
    } catch (err) { return 'error'; }
  }

  async _loadAll() {
    const c = this._config; const hass = this._hass;
    if (!hass) return;
    const today = startOfDay(new Date());
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    const weekEnd = addDays(monday, 9); // ganze Woche plus der Montag danach (für „morgen“ am Sonntag)
    const jobs = [];
    if (c.waste_calendar) jobs.push(this._fetchCal(c.waste_calendar, today, addDays(today, 90)).then((r) => { this._cal.waste = r; }));
    if (c.school && c.school.lessons) jobs.push(this._fetchCal(c.school.lessons, monday, weekEnd).then((r) => { this._cal.lessons = r; }));
    if (c.school && c.school.dates) {
      const days = Number(c.school.days) || 28;
      jobs.push(this._fetchCal(c.school.dates, monday, addDays(today, Math.max(days, 8))).then((r) => { this._cal.dates = r; }));
    }
    if (c.kita && c.kita.calendar) jobs.push(this._fetchCal(c.kita.calendar, monday, addDays(today, Math.max(Number(c.kita.days) || 21, 8)), { name: c.kita.name }).then((r) => { this._cal.kita = Array.isArray(r) ? dropRoutine(r, c.kita.hide, c.kita.routine !== false) : r; }));
    if (c.family.length) {
      jobs.push(Promise.all(c.family.map((f) => this._fetchCal(f.entity, monday, weekEnd, { name: f.name }).then((r) => ({ f, r }))))
        .then((all) => {
          this._cal.familyFailed = all.filter((x) => !Array.isArray(x.r)).map((x) => x.f.name || x.f.entity);
          this._cal.family = all.flatMap((x) => (Array.isArray(x.r) ? x.r : []));
        }));
    }
    // Countdown: ein Jahr voraus, deshalb nur einmal je Stunde (und am neuen Tag), nach einem Fehler gleich wieder
    const cals = this._countCalendars();
    if (cals.length && (Date.now() - (this._countAt || 0) > 3600000 || this._countDay !== +today)) {
      jobs.push(Promise.all(cals.map((id) => this._fetchCal(id, today, addDays(today, 366)).then((r) => ({ id, r })))).then((all) => {
        const bad = all.filter((x) => !Array.isArray(x.r));
        // Kurz nicht lesbar: die alten Termine behalten
        if (!bad.some((x) => x.r === 'error') || !this._cal.count) this._cal.count = all.flatMap((x) => (Array.isArray(x.r) ? x.r : []));
        this._cal.countFailed = bad.map((x) => x.id);
        this._countAt = bad.length ? 0 : Date.now(); this._countDay = +today;
      }));
    }
    const shop = this._shoppingEntity();
    if (shop && hass.callWS) {
      jobs.push(hass.callWS({ type: 'todo/item/list', entity_id: shop })
        .then((r) => { this._shop = (r && r.items ? r.items : []).filter((i) => i.status !== 'completed').map((i) => i.summary); })
        .catch(() => { this._shop = 'error'; }));
    }
    await Promise.all(jobs);
    this._renderAll();
  }

  _subscribeForecast() {
    const c = this._config; const hass = this._hass;
    if (!c.weather || !hass.connection || !hass.states[c.weather]) return;
    try {
      const p = hass.connection.subscribeMessage(
        (msg) => { this._hourly = msg.forecast || []; this._renderWeather(); this._renderTop(); },
        { type: 'weather/subscribe_forecast', forecast_type: 'hourly', entity_id: c.weather },
      );
      p.catch(() => {});
      this._unsubs.push(p);
    } catch (err) { /* ohne Vorschau weiter */ }
  }

  // ---------- Aufbau ----------

  _build() {
    const c = this._config;
    this.style.height = c.height;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
<div class="stage">
  <section class="card" id="top"></section>
  <section class="card" id="route"></section>
  <div class="mid">
    <div class="lcol"><section class="card" id="weather"${c.weather_link ? ' data-action="weather" style="cursor:pointer"' : ''}></section><section class="card grow list" id="family"></section></div>
    <div class="rcol">
      <section class="card" id="school"></section>
      <section class="card" id="countdown" style="display:none"></section>
      <div class="brow"><section class="card" id="batteries"></section><section class="card" id="shopping"></section></div>
    </div>
  </div>
  <section class="card" id="week"${c.week_link ? ' data-action="week" style="cursor:pointer"' : ''}></section>
  <div class="ov" id="ov" hidden></div>
</div>`;
    this._built = true;
    this._fit();
  }

  _update() {
    const hass = this._hass; const c = this._config;
    const dark = c.theme === 'dark' || (c.theme === 'auto' && hass.themes && hass.themes.darkMode);
    this.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (!this._built) this._build();
    this._renderAll();
  }

  _renderAll() {
    if (!this._built) return;
    this._renderTop(); this._renderRoute(); this._renderWeather(); this._renderFamily();
    this._renderSchool(); this._renderCountdown(); this._renderBatteries(); this._renderShopping(); this._renderWeek();
  }

  _tick() { if (this._built) { this._renderTop(); this._renderRoute(); this._renderSchool(); this._renderCountdown(); } }

  /** innerHTML nur setzen, wenn sich der Inhalt geändert hat. */
  _set(id, html) {
    if (this._sig[id] === html) return;
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    this._sig[id] = html; el.innerHTML = html;
  }

  _state(entity) { return entity && this._hass ? this._hass.states[entity] : undefined; }

  /**
   * Fahrzeit einer Teilstrecke. Liefert der Sensor gerade nichts (z. B. nach einem Neustart oder wenn Waze kurz
   * nicht antwortet), nimmt die Karte den letzten Wert der letzten 6 Stunden (src 'last', at = Zeitpunkt),
   * sonst die übliche Zeit usual (src 'usual'). { minutes, src, at }.
   */
  _travel(s) {
    if (typeof s.travel === 'number') return { minutes: s.travel, src: 'fixed' };
    const live = this._number(s.travel);
    if (live != null) return { minutes: live, src: 'live' };
    const last = this._lastKnown(s.travel);
    if (last) return { minutes: last.value, src: 'last', at: last.at };
    if (s.usual != null && Number.isFinite(Number(s.usual))) return { minutes: Number(s.usual), src: 'usual' };
    return { minutes: null, src: 'none' };
  }

  /** Letzter Zahlenwert eines Sensors aus dem Verlauf (6 Stunden), höchstens alle 5 Minuten neu geholt. */
  _lastKnown(entity) {
    if (!entity || !this._hass || !this._hass.callApi) return null;
    this._last = this._last || {};
    const e = this._last[entity];
    if (!e || Date.now() - e.fetched > 5 * 60000) {
      this._last[entity] = { fetched: Date.now(), value: e && e.value, at: e && e.at };
      const start = new Date(Date.now() - 6 * 3600000).toISOString();
      this._hass.callApi('GET', `history/period/${encodeURIComponent(start)}?filter_entity_id=${encodeURIComponent(entity)}&minimal_response&no_attributes`)
        .then((res) => {
          const rows = Array.isArray(res) && Array.isArray(res[0]) ? res[0] : [];
          for (let k = rows.length - 1; k >= 0; k--) {
            const v = Number(rows[k].state ?? rows[k].s);
            if (rows[k].state !== '' && Number.isFinite(v)) {
              const t = rows[k].last_changed || rows[k].lu;
              this._last[entity] = { fetched: Date.now(), value: v, at: t ? new Date(typeof t === 'number' ? t * 1000 : t) : null };
              if (this._built) { this._renderTop(); this._renderRoute(); }
              return;
            }
          }
        }).catch(() => {});
    }
    const cur = this._last[entity];
    return cur && cur.value != null ? { value: cur.value, at: cur.at } : null;
  }

  _number(entity) {
    const s = this._state(entity);
    if (!s || BAD_STATES.includes(s.state)) return null;
    const v = Number(s.state);
    return Number.isFinite(v) ? v : null;
  }

  /** Hinweis, wenn ein Kalender fehlt oder nicht lädt; '' wenn alles gut ist. */
  _calProblem(key, name) {
    const v = this._cal[key];
    if (v === 'missing') return `${name} nicht gefunden`;
    if (v === 'error') return `${name} nicht lesbar`;
    return '';
  }

  /** Pendelroute der gewählten Variante durchrechnen. */
  _route() {
    const c = this._config; if (!c.route) return null;
    const variants = c.route.variants;
    const v = variants[this._variant] || variants[0];
    const stops = v.stops.map((s, i) => ({
      name: s.name || `Halt ${i + 1}`, info: s.info || '', arrive_by: s.arrive_by,
      ...(i > 0 ? this._travel(s) : { minutes: null }),
      usual: s.usual != null ? Number(s.usual) : null, stay: Number(s.stay) || 0,
    }));
    return computeRoute(stops, new Date(), c.route.buffer != null ? Number(c.route.buffer) : 5);
  }

  /**
   * Freier Tag (Wochenende, Ferien, Feiertag): niemand pendelt. Mit Stundenplan zählt, ob heute Stunden drinstehen,
   * sonst Samstag und Sonntag. Ergebnis null an Pendeltagen, sonst { next } mit dem Beginn des nächsten Schultags.
   */
  _freeDay() {
    const c = this._config; const now = new Date(); const l = this._cal.lessons;
    if (c.school && c.school.lessons && Array.isArray(l)) {
      if (schoolDay(l, now)) return null;
      for (let d = 1; d <= 9; d++) { const n = schoolDay(l, addDays(now, d)); if (n) return { next: n.begin }; }
      return { next: null };
    }
    if (c.school && c.school.lessons && l === undefined) return null; // Stundenplan lädt noch
    return now.getDay() % 6 === 0 ? { next: null } : null;
  }

  /**
   * Kein Pendeln: heute frei (wie _freeDay) oder abends, wenn die Karte schon für morgen plant
   * und morgen keine Schule ist (Ferien, Feiertag, Wochenende). { next, tomorrow } oder null.
   */
  _noCommute(r) {
    const free = this._freeDay();
    if (free) return free;
    const c = this._config; const l = this._cal.lessons;
    if (!r || !r.tomorrow || !(c.school && c.school.lessons && Array.isArray(l))) return null;
    const now = new Date();
    if (schoolDay(l, addDays(now, 1))) return null;
    for (let d = 2; d <= 21; d++) { const n = schoolDay(l, addDays(now, d)); if (n) return { next: n.begin, tomorrow: true }; }
    return { next: null, tomorrow: true };
  }

  _todayLessons() {
    const l = this._cal.lessons;
    return Array.isArray(l) ? schoolDay(l, new Date()) : null;
  }

  // ---------- Kopfkarte ----------

  _renderTop() {
    const c = this._config; const now = new Date();
    const r = this._route();
    let state = 'none'; let icon = ICON_SUN; let title; const sub = [];
    const free = this._noCommute(r);
    if (free) {
      // Freier Tag (heute oder, abends, morgen): kein Losfahren, dafür was ansteht und wann die Schule wieder losgeht.
      title = `Guten ${now.getHours() < 11 ? 'Morgen' : now.getHours() < 18 ? 'Tag' : 'Abend'}`;
      sub.push(free.tomorrow ? 'Morgen frei' : 'Heute frei');
      const fam = (Array.isArray(this._cal.family) ? this._cal.family : []).filter((e) => !e.allDay && dayDiff(e.start, now) === 0 && e.end > now).sort((a, b) => a.start - b.start);
      if (fam.length) sub.push(`${hhmm(fam[0].start)} ${fam[0].title}`);
      if (free.next) { const dd = dayDiff(free.next, now); sub.push(`Schule wieder ${dd === 1 ? 'morgen' : dd > 6 ? `${WD_LONG[free.next.getDay()]} ${ddmm(free.next)}` : WD_LONG[free.next.getDay()]} ${hhmm(free.next)}`); }
    } else if (r && r.complete) {
      icon = ICON_CAR;
      state = r.late ? 'bad' : r.delay >= 10 ? 'bad' : r.delay >= 3 ? 'warn' : 'good';
      if (r.late) title = 'Jetzt losfahren';
      else if (r.anchor > 0) title = `${r.tomorrow ? 'Morgen losfahren um' : 'Losfahren um'} ${hhmm(r.depart)}`;
      else title = 'Losfahren';
      if (!r.late && !r.tomorrow && r.anchor > 0) sub.push(`in ${Math.max(0, Math.round((r.depart - now) / 60000))} Min.`);
      if (r.anchor > 0) sub.push(`${r.stops[r.anchor].name} bis ${r.stops[r.anchor].arrive_by}`);
      sub.push(r.delay >= 1 ? `Verkehr +${r.delay} Min.` : 'Verkehr wie üblich');
    } else if (r) {
      icon = ICON_CAR; state = 'warn'; title = 'Fahrzeit fehlt';
      sub.push('mindestens ein Fahrzeit-Sensor liefert keinen Wert');
    } else {
      title = `Guten ${now.getHours() < 11 ? 'Morgen' : now.getHours() < 18 ? 'Tag' : 'Abend'}`;
    }
    const sd = this._todayLessons();
    if (sd && c.school && sd.end > now) sub.push(`Schulschluss ${c.school.name ? `${c.school.name} ` : ''}${hhmm(sd.end)}`);

    let waste = ''; let outBtn = '';
    if (c.waste_calendar || c.waste.length) {
      const items = this._wasteItems();
      let cls = ''; let label = 'Müll'; let main;
      const prob = this._calProblem('waste', 'Kalender');
      if (prob) { main = `<span class="hint">${esc(prob)}</span>`; }
      else if (!items.length) main = c.waste_calendar && this._cal.waste === undefined ? '<span class="mu">lädt …</span>' : 'keine Abholung';
      else {
        const first = items[0];
        const same = first.days == null ? [first] : items.filter((i) => i.days === first.days);
        if (first.days === 1) { cls = 'warn'; label = 'Müll · heute rausstellen'; }
        else if (first.days === 0) { cls = 'bad'; label = 'Müll · heute Abholung'; }
        else label = `Müll · ${first.text}`;
        if (this._wasteOut(first.days)) { cls = 'good'; label = 'Müll · steht draußen'; }
        main = esc(same.map((i) => i.name).join(' + '));
        // Am Nachmittag und Abend vor der Abholung groß in der Kopfkarte erinnern.
        const [fh, fm] = String(c.waste_reminder || '14:00').split(':').map(Number);
        if (first.days === 1 && !this._wasteOut(1) && c.waste_reminder !== false && now.getHours() * 60 + now.getMinutes() >= fh * 60 + (fm || 0)) {
          const names = same.map((i) => i.name).join(' + ');
          icon = ICON_BIN; state = 'warn';
          title = `${names} rausstellen`;
          sub.unshift(this._wasteFail ? 'Speichern ging nicht, bitte noch einmal tippen' : 'Abholung morgen früh');
          if (this._wasteHelper()) outBtn = this._outButton(1);
        }
      }
      waste = `<div style="min-width:0;cursor:pointer" data-action="waste"><h2 class="${cls}">${esc(label)}</h2><div class="big cut" style="max-width:260px">${main}</div></div><div class="vr"></div>`;
    }
    // NINA: schwere Warnungen übernehmen die Kopfkarte, leichtere stehen als Chip daneben.
    const warns = this._warnings();
    const big = warns.find((x) => x.level >= 3);
    if (big) {
      outBtn = '';
      icon = ICON_WARN; state = 'bad';
      title = big.headline;
      sub.splice(0, sub.length, ...[big.expires ? `bis ${dayDiff(big.expires, now) === 0 ? hhmm(big.expires) : `${WD[big.expires.getDay()]} ${hhmm(big.expires)}`}` : '', big.sender].filter(Boolean));
    }
    const small = warns.filter((x) => x !== big);
    const tap = big ? ` data-action="nina" data-id="${esc(big.id)}"` : '';
    // Lange Warntexte laufen als Laufschrift durch (siehe _marquee), statt abgeschnitten zu werden.
    const warnChip = small.length ? `<span class="chip ${small[0].level >= 2 ? 'warn' : ''} big" data-action="nina" data-id="${esc(small[0].id)}" style="max-width:380px;cursor:pointer">${ICON_WARN_S}<span class="mq"><span class="mqi">${esc(small[0].headline)}</span></span>${small.length > 1 ? `<span style="flex:none;margin-left:6px">+${small.length - 1}</span>` : ''}</span>` : '';
    const w = this._state(c.weather);
    const rain = w && (HEAVY_CONDITIONS.includes(w.state) || needUmbrella(now, this._hourly, Number(c.rain_min_mm) || 1));
    const rainChip = rain ? `<span class="chip rain">${ICON_UMBRELLA}${esc(c.rain_hint)}</span>` : '';
    this._set('top', `<div class="sign ${state}"${tap}>${icon}</div>
<div style="flex:1;min-width:0"${tap}><div class="ttl${big ? ' warnttl' : ''}">${esc(title)}</div><div class="subl">${esc(sub.join(' · '))}</div></div>${outBtn}<div class="row" style="gap:8px;flex:none;flex-direction:column;align-items:flex-end">${warnChip}${rainChip}</div>
<div class="field">${waste}<div><h2>${esc(WD_LONG[now.getDay()])}, ${ddmm(now)}</h2><div class="clock">${hhmm(now)}</div></div></div>`);
    this._marquee();
  }

  /** Laufschrift: Text, der nicht in sein Feld passt, langsam hin- und zurückschieben (ca. 40 px pro Sekunde). */
  _marquee() {
    const run = () => this.shadowRoot.querySelectorAll('.mq').forEach((box) => {
      const inner = box.firstElementChild;
      const over = inner ? inner.scrollWidth - box.clientWidth : 0;
      box.classList.toggle('run', over > 4);
      if (over > 4) { box.style.setProperty('--mqx', `-${over}px`); box.style.setProperty('--mqd', `${Math.max(4, over / 40 + 3).toFixed(1)}s`); }
    });
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run).catch(() => {}); // nach dem Laden der Schrift neu messen
  }

  /** Helfer „Müll draußen“ (input_datetime), falls eingetragen und vorhanden. */
  _wasteHelper() { const s = this._state(this._config.waste_done); return s && s.state !== 'unavailable' ? s : null; }

  /** Stehen die Tonnen für die Abholung in `days` Tagen schon draußen? Der Helfer trägt dann genau dieses Datum. */
  _wasteOut(days) {
    const s = this._wasteHelper();
    return !!s && String(s.state).slice(0, 10) === isoDate(addDays(startOfDay(new Date()), days));
  }

  _outButton(days) {
    const out = this._wasteOut(days);
    return `<button class="outbtn${out ? ' on' : ''}" data-action="out" data-days="${days}">${out ? 'Doch nicht draußen' : 'Steht draußen'}</button>`;
  }

  /** „Steht draußen“ merken bzw. zurücknehmen (Datum von gestern = nichts draußen). */
  async _toggleOut(days) {
    const date = isoDate(addDays(startOfDay(new Date()), this._wasteOut(days) ? -1 : days));
    try {
      await this._hass.callService('input_datetime', 'set_datetime', { entity_id: this._config.waste_done, date });
      this._wasteFail = false;
    } catch (err) { this._wasteFail = true; }
    this._renderTop();
    this._closeOv();
  }

  /** Nächste Abholungen, früheste zuerst: [{ name, days, text }]. */
  _wasteItems() {
    const c = this._config; const now = new Date(); const today = startOfDay(now);
    const pickedUp = now.getHours() >= 12; // ab Mittag ist die heutige Abholung vorbei, dann zählt die nächste
    const items = [];
    if (Array.isArray(this._cal.waste)) {
      const seen = new Set();
      this._cal.waste.map((e) => ({ name: e.title, days: Math.round((startOfDay(e.start) - today) / 86400000) }))
        .filter((e) => e.days > 0 || (e.days === 0 && !pickedUp)).sort((a, b) => a.days - b.days)
        .forEach((e) => { if (!seen.has(e.name)) { seen.add(e.name); items.push({ ...e, text: dayWord(e.days) }); } });
    }
    for (const w of c.waste) {
      const s = this._state(w.entity);
      const name = w.name || (s && s.attributes.friendly_name) || w.entity;
      if (!s || BAD_STATES.includes(s.state)) continue;
      const days = wasteDays(s.state, s.attributes, now);
      if (days != null && (days > 0 || (days === 0 && !pickedUp))) items.push({ name, days, text: dayWord(days) });
    }
    return items.sort((a, b) => a.days - b.days);
  }

  /** Alle kommenden Abholungen (Kalender: jeder Termin, Sensoren: je Tonne die nächste), früheste zuerst. */
  _wasteAll() {
    const c = this._config; const now = new Date(); const today = startOfDay(now);
    const pickedUp = now.getHours() >= 12;
    const out = [];
    if (Array.isArray(this._cal.waste)) {
      for (const e of this._cal.waste) {
        const days = Math.round((startOfDay(e.start) - today) / 86400000);
        if (days > 0 || (days === 0 && !pickedUp)) out.push({ name: e.title, days, date: startOfDay(e.start) });
      }
    }
    for (const w of c.waste) {
      const st = this._state(w.entity);
      if (!st || BAD_STATES.includes(st.state)) continue;
      const days = wasteDays(st.state, st.attributes, now);
      if (days != null && (days > 0 || (days === 0 && !pickedUp))) out.push({ name: w.name || st.attributes.friendly_name || w.entity, days, date: addDays(today, days) });
    }
    return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  }

  /** Fenster mit allen kommenden Müllterminen; schließt sich nach 60 Sekunden von selbst. */
  _openWaste() {
    const ov = this.shadowRoot.getElementById('ov');
    if (!ov) return;
    const c = this._config;
    const all = this._wasteAll();
    const rows = all.slice(0, 24).map((x, i) => `<div class="wrow${x.days <= 1 ? ' soon' : ''}"><span class="wi" style="${wasteColor(x.name)}">${/weihnacht|tannen|baum/i.test(x.name) ? ICON_TREE_S : /schadstoff|problem|sondermüll|sondermuell/i.test(x.name) ? ICON_HAZARD_S : /sperr/i.test(x.name) ? ICON_TRUCK_S : ICON_BIN_S}</span><span class="wd"><b>${WD[x.date.getDay()]}</b> ${ddmm(x.date)}</span><span class="wn cut">${esc(x.name)}</span>${x.days <= 1 && i === 0 && this._wasteHelper() ? this._outButton(x.days) : ''}<span class="chip${x.days > 1 ? '' : this._wasteOut(x.days) ? ' good' : ' warn'}">${x.days <= 1 && this._wasteOut(x.days) ? 'steht draußen' : dayWord(x.days)}</span></div>`).join('');
    const more = all.length > 24 ? `<div class="mu" style="padding:6px 4px">+ ${all.length - 24} weitere</div>` : '';
    ov.innerHTML = `<div class="ovbox" role="dialog" aria-label="Müll – nächste Abholungen"><div class="hd"><h2>Müll · nächste Abholungen</h2><button class="tab" data-action="close" aria-label="Schließen">✕</button></div>
<div class="wlist">${rows || '<div class="msg">Keine Abholungen in den nächsten Wochen</div>'}${more}</div>${c.waste_done && !this._wasteHelper() ? `<div class="hint">Helfer ${esc(c.waste_done)} nicht gefunden</div>` : ''}</div>`;
    ov.hidden = false;
    clearTimeout(this._ovTimer);
    this._ovTimer = setTimeout(() => this._closeOv(), 60000);
  }

  _closeOv() {
    const ov = this.shadowRoot && this.shadowRoot.getElementById('ov');
    if (ov) { ov.hidden = true; ov.innerHTML = ''; }
    clearTimeout(this._ovTimer);
  }

  // ---------- Pendeln ----------

  _renderRoute() {
    const c = this._config;
    if (!c.route) { this._set('route', '<div class="hd"><h2>Pendeln heute</h2></div><div class="msg">Keine Pendelroute eingetragen (route)</div>'); return; }
    const r = this._route();
    const variants = c.route.variants;
    const tabs = variants.length > 1 ? variants.map((x, i) => `<button class="tab${i === this._variant ? ' on' : ''}" data-action="variant" data-i="${i}">${esc(x.name || `Variante ${i + 1}`)}</button>`).join('') : '';
    const free = this._noCommute(this._route());
    const nd = free && free.next;
    // Gesamtdauer: alle Teilstrecken plus Aufenthalte, dazu die Ankunft am letzten Halt.
    const last = r.stops[r.stops.length - 1];
    const total = r.complete && r.total != null && r.stops.length > 1 ? ` · gesamt ${Math.round(r.total)} min` : '';
    const head = free ? `${total}${nd ? ` · nächster Schultag ${WD[nd.getDay()]} ${ddmm(nd)}` : ''}`
      : r.complete && r.depart ? ` · ab ${esc(r.stops[0].name)} ${hhmm(r.depart)}${total}${last && last.eta ? ` · an ${esc(last.name)} ${hhmm(last.eta)}` : ''}` : '';
    const legs = r.stops.slice(1).map((s) => {
      let chip = '';
      if (s.minutes == null) chip = '<span class="chip bad">keine Daten</span>';
      else if (s.src === 'last') chip = `<span class="chip plain">${s.at ? `Stand ${hhmm(s.at)}` : 'letzter Wert'}</span>`;
      else if (s.src === 'usual') chip = '<span class="chip plain">geschätzt</span>';
      else if (s.diff != null) {
        const st = legState(s.diff);
        if (st === 'good' && s.diff <= -2) chip = `<span class="chip good">−${Math.round(-s.diff)} min</span>`;
        else if (st === 'good') chip = '<span class="chip plain">wie üblich</span>';
        else chip = `<span class="chip ${st === 'bad' ? 'bad' : 'warn'}">+${Math.round(s.diff)} min</span>`;
      }
      const subParts = [];
      if (s.eta && !free) subParts.push(`an ${hhmm(s.eta)}`);
      if (s.arrive_by && !free) subParts.push(`bis ${s.arrive_by}`);
      return `<div class="leg"><div class="row" style="gap:8px"><span class="nm cut">${esc(s.name)}</span><span class="who cut">${esc(s.info)}</span><span style="flex:1"></span>${chip}</div>
<div style="display:flex;align-items:baseline;gap:6px;margin-top:2px"><span class="min">${s.minutes == null ? '–' : Math.round(s.minutes)}</span><span class="mu" style="font-size:14px">min</span></div>
<div class="sub cut">${esc(subParts.join(' · '))}</div></div>`;
    }).join('');
    let map = '';
    if (c.map_url) {
      const worst = r.stops.slice(1).reduce((w, s) => Math.max(w, s.slow || 0), 0);
      const word = !r.complete ? 'Fahrzeit fehlt' : worst >= 10 ? 'Stau auf der Strecke' : worst >= 3 ? 'Strecke teils zäh' : 'Strecke frei';
      map = `<div class="map"${c.map_link ? ' data-action="map" style="cursor:pointer"' : ''}><iframe src="${esc(c.map_url)}" title="Verkehrslage" loading="lazy" referrerpolicy="no-referrer" tabindex="-1"></iframe>
<span class="tag" style="left:8px;top:8px">${esc(word)}</span></div>`;
    }
    this._set('route', `<div class="hd"><h2>${esc(free ? 'Fahrzeiten jetzt' : c.route.title || 'Pendeln heute')}${head}</h2><div class="row" style="gap:6px">${tabs}</div></div>
<div class="prow"><div class="legs" style="grid-template-columns:repeat(${Math.max(1, r.stops.length - 1)},minmax(0,1fr))">${legs}</div>${map}</div>`);
  }

  // ---------- Wetter ----------

  _renderWeather() {
    const c = this._config; if (!this._built) return;
    const w = this._state(c.weather);
    if (!c.weather || !w) { this._set('weather', `<div class="hd"><h2>Wetter heute</h2></div><div class="msg hint">${c.weather ? 'Wetter-Entität nicht gefunden' : 'Kein Wetter eingetragen (weather)'}</div>`); return; }
    const now = new Date(); const a = w.attributes;
    const sun = this._state(c.sun);
    const night = sun && sun.state === 'below_horizon';
    const cond = w.state === 'sunny' && night ? 'clear-night' : w.state;
    const temp = num(a.temperature);
    const feels = num(a.apparent_temperature);
    const umbrella = needUmbrella(now, this._hourly, Number(this._config.rain_min_mm) || 1) || HEAVY_CONDITIONS.includes(w.state);
    const hl = weatherHeadline(now, this._hourly, w.state);
    const feel = [feels == null ? '' : `gefühlt ${fmtNum(feels)}°`, CONDITIONS[w.state] || ''].filter(Boolean).join(' · ');
    this._set('weather', `<div class="hd"><h2>Wetter heute</h2>${umbrella ? `<span class="chip warn">${esc(this._config.rain_hint)}</span>` : ''}</div>
<div class="hero">${wxIcon(cond, 72)}<div style="flex:none"><div class="temp">${temp == null ? '–' : fmtNum(temp, 1)}<small>°</small></div><div class="mu" style="font-size:12px;margin-top:4px;white-space:nowrap">${esc(feel)}</div></div>
<div class="vr"></div><div class="hl">${esc(hl)}</div></div>
${this._hoursChart(now)}`);
  }

  /** Stundenverlauf wie „12 Stunden“ der Wetterkarte, auf 7 Zeitpunkte (alle 2 Stunden) verdichtet. */
  _hoursChart(now) {
    if (this._hourly === null) return '<div class="msg">Vorhersage wird geladen</div>';
    const t0 = now.getTime();
    const all = normHourly(this._hourly).filter((h) => h.t + 3600000 > t0);
    const rows = all.filter((_, i) => i % 2 === 0).slice(0, 7);
    if (rows.length < 2) return '<div class="msg">Keine Stundenvorhersage verfügbar</div>';
    const W = 332; const H = 156; const n = rows.length; const step = W / n;
    const cx = (i) => step * (i + 0.5);
    const sun = this._state(this._config.sun);
    const isDay = (t) => {
      if (!sun || !sun.attributes.next_rising || !sun.attributes.next_setting) return true;
      const h = new Date(t).getHours(); return h >= 7 && h < 17;
    };
    const heads = rows.map((p, i) => {
      const x = cx(i);
      const bg = i === 0 ? `<rect x="${(x - step / 2 + 1).toFixed(1)}" y="0" width="${(step - 2).toFixed(1)}" height="${H}" rx="6" fill="var(--inner)"/>` : '';
      const cond = p.cond === 'sunny' && !isDay(p.t) ? 'clear-night' : p.cond;
      return `${bg}<text x="${x.toFixed(1)}" y="12" text-anchor="middle" style="${i === 0 ? 'fill:var(--text);font-weight:700' : ''}">${i === 0 ? 'Jetzt' : `${new Date(p.t).getHours()} Uhr`}</text>
<g transform="translate(${(x - 13).toFixed(1)} 16)">${wxIcon(cond, 26).replace('<svg class="wx"', '<svg')}</g>`;
    }).join('');
    const base = 136;
    const temps = rows.map((p) => p.temp);
    const valid = temps.filter((v) => v != null);
    const probAny = rows.some((p) => p.prob != null);
    let body = `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/>`;
    if (valid.length >= 2) {
      const tmin = Math.min(...valid); const tmax = Math.max(...valid);
      const tTop = 64; const tBot = 100;
      const y = (v) => (tmax === tmin ? (tTop + tBot) / 2 : tTop + ((tmax - v) / (tmax - tmin)) * (tBot - tTop));
      const pts = temps.map((v, i) => (v == null ? null : [cx(i), y(v)])).filter(Boolean);
      const line = smooth(pts);
      const area = `${line}L${pts[pts.length - 1][0].toFixed(1)} ${base}L${pts[0][0].toFixed(1)} ${base}Z`;
      body = `<defs><linearGradient id="tg" gradientUnits="userSpaceOnUse" x1="0" y1="${tTop}" x2="0" y2="${tBot}"><stop offset="0" stop-color="${tempColor(tmax)}"/><stop offset="1" stop-color="${tempColor(tmin)}"/></linearGradient>
<linearGradient id="ta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--temp)" stop-opacity=".22"/><stop offset="1" stop-color="var(--temp)" stop-opacity="0"/></linearGradient></defs>
<path d="${area}" fill="url(#ta)"/>${body}
<path d="${line}" fill="none" stroke="url(#tg)" stroke-width="3" stroke-linecap="round"/>
${pts.map((q) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3.2" fill="var(--card)" stroke="url(#tg)" stroke-width="2"/>`).join('')}
${temps.map((v, i) => (v == null ? '' : `<text class="t" x="${cx(i).toFixed(1)}" y="${(y(v) - 9).toFixed(1)}" text-anchor="middle">${fmtNum(v)}°</text>`)).join('')}`;
    }
    const mmMax = Math.max(2, ...rows.map((p) => p.mm));
    const bars = rows.map((p, i) => {
      const x = cx(i);
      const mm = p.mm || 0;
      const bh = mm >= 0.05 ? Math.max(3, (mm / mmMax) * 18) : p.mm === 0 && p.prob != null && p.prob >= 30 ? Math.max(2, (p.prob / 100) * 14) : 0;
      return `${bh ? `<rect x="${(x - step * 0.3).toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${(step * 0.6).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="var(--rain)"/>` : ''}
${p.prob == null || !probAny ? '' : `<text class="${p.prob >= 30 ? 'p' : ''}" x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle">${fmtNum(p.prob)} %</text>`}`;
    }).join('');
    return `<svg class="ch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Temperatur und Regen der nächsten Stunden">${heads}${body}${bars}</svg>`;
  }

  // ---------- Familie ----------

  _renderFamily() {
    const c = this._config;
    if (!c.family.length) { this._set('family', '<div class="hd"><h2>Familie</h2></div><div class="msg">Kein Familienkalender eingetragen (family)</div>'); return; }
    const ev = this._cal.family;
    const failed = this._cal.familyFailed && this._cal.familyFailed.length ? `<span class="hint" style="font-size:12px">${esc(this._cal.familyFailed.join(', '))} fehlt</span>` : '<span class="mu">heute und morgen</span>';
    if (ev === undefined) { this._set('family', `<div class="hd"><h2>Familie</h2>${failed}</div><div class="msg">Termine werden geladen …</div>`); return; }
    const now = new Date(); const maxRows = 4; let used = 0;
    const groups = [0, 1].map((n) => {
      const day = addDays(now, n);
      const list = eventsForDay(ev, day).filter((e) => n > 0 || e.allDay || e.end > now);
      const take = list.slice(0, Math.max(0, maxRows - used)); used += take.length;
      const label = n === 0 ? 'Heute' : `Morgen, ${WD[day.getDay()]}`;
      const items = take.length ? take.map((e) => `<div class="it"><span class="tm">${e.allDay ? 'ganzt.' : e.start < startOfDay(day) ? '…' : hhmm(e.start)}</span><span class="ti">${esc(e.title)}</span>${e.who ? `<span class="chip">${esc(e.who)}</span>` : ''}</div>`).join('')
        : '<div class="it mu">Keine Termine</div>';
      const more = list.length > take.length ? `<div class="mu" style="font-size:12px;padding-top:4px">und ${list.length - take.length} weitere</div>` : '';
      return `<div><h2>${label}</h2>${items}${more}</div>`;
    }).join('');
    this._set('family', `<div class="hd"><h2>Familie</h2>${failed}</div>${groups}`);
  }

  // ---------- Schule ----------

  _renderSchool() {
    const c = this._config; if (!this._built) return;
    const s = c.school;
    const k = c.kita && c.kita.calendar ? c.kita : null;
    const title = [s ? `Schule${s.name ? ` · ${esc(s.name)}` : ''}` : '', k ? `KiTa${k.name ? ` · ${esc(k.name)}` : ''}` : ''].filter(Boolean).join(' und ');
    if (!s && !k) { this._set('school', '<div class="hd"><h2>Schule und KiTa</h2></div><div class="msg">Keine Schule und keine KiTa eingetragen (school, kita)</div>'); return; }
    if (!s) return this._renderKitaOnly(k, title);
    const now = new Date();
    const lessonsOk = s.lessons && Array.isArray(this._cal.lessons);
    const today = lessonsOk ? schoolDay(this._cal.lessons, now) : null;
    // Heute frei oder Schule schon aus: den nächsten Schultag zeigen statt einer leeren Fläche.
    let sd = today && now < today.end ? today : null; let ahead = 0;
    if (lessonsOk && !sd) {
      for (let d = 1; d <= 9 && !sd; d++) { const n = schoolDay(this._cal.lessons, addDays(now, d)); if (n) { sd = n; ahead = d; } }
    }
    // Kopfzeile: welcher Tag gezeigt wird, mit Beginn und Schluss
    const pills = [];
    if (lessonsOk) {
      const label = !ahead ? 'Heute' : ahead === 1 ? 'Morgen' : `${WD[sd.begin.getDay()]} ${ddmm(sd.begin)}`;
      if (!today && !ahead) pills.push('<span class="chip">Heute frei</span>');
      else if (sd) pills.push(`${!today ? '<span class="chip">Heute frei</span>' : ''}<span class="chip warn"><span>${label} ${hhmm(sd.begin)} – <b>${hhmm(sd.end)}</b></span></span>`);
      else pills.push('<span class="chip">Schule aus</span>');
    }
    // Stundenplan (links)
    let left;
    const lp = this._calProblem('lessons', 'Stundenplan-Kalender');
    if (!s.lessons) left = '<div class="msg">Kein Stundenplan eingetragen (school.lessons)</div>';
    else if (lp) left = `<div class="msg hint">${esc(lp)}</div>`;
    else if (this._cal.lessons === undefined) left = '<div class="msg">Stundenplan wird geladen …</div>';
    else if (!sd) left = '<div class="msg">Keine Schule in den nächsten Tagen</div>';
    else {
      const list = sd.lessons.slice(0, 8);
      left = `<div class="tt" style="grid-template-columns:repeat(${list.length},minmax(0,1fr))">${list.map((l, i) => {
        const cur = l.start <= now && l.end > now;
        return `<div class="lesson${l.note || cur ? ' warn' : ''}"${l.end < now ? ' style="opacity:.5"' : ''}><div class="f"><span class="nr">${i + 1}</span><span class="cut">${esc(l.title)}</span></div><div class="t">${l.note ? `<span class="note">${esc(l.note)}</span>` : `${hhmm(l.start)}–${hhmm(l.end)}`}</div></div>`;
      }).join('')}</div>`;
    }
    // Als Nächstes (rechts): morgen und die Schultermine in einer Liste
    const days = Number(s.days) || 28; const max = Math.min(Number(s.max) || 8, this._tight ? 6 : Infinity); // wenig Platz: siehe _fitBottom
    const rows = [];
    const dp = this._calProblem('dates', 'Schultermine-Kalender');
    const tomorrowDay = addDays(now, 1);
    let dates = [];
    if (s.dates && Array.isArray(this._cal.dates)) {
      const until = addDays(startOfDay(now), days);
      dates = this._cal.dates.filter((e) => e.end > now && e.start < until).map((e) => ({ ...e, src: 'Schule' }));
    }
    const kp = k ? this._calProblem('kita', 'KiTa-Kalender') : '';
    if (k && Array.isArray(this._cal.kita)) {
      const until = addDays(startOfDay(now), Number(k.days) || 21);
      dates = dates.concat(this._cal.kita.filter((e) => e.end > now && e.start < until).map((e) => ({ ...e, src: `KiTa${k.name ? ` ${k.name}` : ''}`, kita: true })));
    }
    dates.sort((a, b) => a.start - b.start);
    const row = (day, ti, sub, chip, cls = '') => `<div class="date"><div class="cal"><span>${WD[day.getDay()].toUpperCase()}</span><b>${day.getDate()}</b></div>
<div style="flex:1;min-width:0"><div class="ti">${ti}</div>${sub ? `<div class="su">${esc(sub)}</div>` : ''}</div><span class="chip ${cls}">${chip}</span></div>`;
    let tomorrowRow = '';
    if (lessonsOk) {
      const t = schoolDay(this._cal.lessons, tomorrowDay);
      const special = dates.filter((e) => !e.kita && dayDiff(e.start, tomorrowDay) === 0);
      const extra = special.length ? special[0] : null;
      if (extra) dates = dates.filter((e) => e !== extra);
      const ti = t ? `Schule ${hhmm(t.begin)} – ${hhmm(t.end)}` : 'keine Schule';
      // Steht morgen schon oben als Stundenplan, braucht es die Zeile nur für einen besonderen Termin.
      // Morgen Wochenende ohne Besonderes: keine eigene Zeile.
      const weekend = tomorrowDay.getDay() % 6 === 0 && !t && !extra;
      if ((ahead !== 1 || extra) && !weekend) tomorrowRow = row(tomorrowDay, esc(extra ? `${extra.title}` : ti), extra ? ti : '', 'morgen', 'warn');
    }
    if (dp) rows.push(`<div class="mu hint" style="padding:6px 0">${esc(dp)}</div>`);
    if (kp) rows.push(`<div class="mu hint" style="padding:6px 0">${esc(kp)}</div>`);
    else if (s.dates && this._cal.dates === undefined) rows.push('<div class="msg">Termine werden geladen …</div>');
    const startTomorrow = startOfDay(tomorrowDay);
    let placed = !tomorrowRow;
    dates.slice(0, Math.max(0, max - (tomorrowRow ? 1 : 0))).forEach((e) => {
      if (!placed && e.start >= startTomorrow) { rows.push(tomorrowRow); placed = true; }
      const d = Math.max(0, dayDiff(e.start, now));
      const lastDay = e.allDay ? addDays(e.end, -1) : e.end;
      const multi = dayDiff(lastDay, e.start) >= 1;
      const today = d === 0 && e.kita && e.note;
      const sub = [e.src, e.allDay ? (multi ? `bis ${ddmm(lastDay)}` : 'ganztägig') : `${hhmm(e.start)}${e.end > e.start ? `–${hhmm(e.end)}` : ''}`, today ? '' : e.note].filter(Boolean).join(' · ');
      rows.push(row(e.start, esc(e.title), sub, today ? esc(e.note) : e.start <= now ? 'läuft' : untilWord(d), d <= 1 ? 'warn' : ''));
    });
    if (!placed) rows.push(tomorrowRow);
    if (!dates.length && rows.length <= 1 && (Array.isArray(this._cal.dates) || Array.isArray(this._cal.kita))) rows.push('<div class="mu" style="padding:8px 0">Keine Termine in den nächsten Wochen</div>');
    this._set('school', `<div class="hd"><h2>${title}</h2><div class="row" style="gap:6px">${pills.join('')}</div></div>
${left}<h2 style="margin-top:6px">Als Nächstes · ${k ? 'Schule und KiTa' : 'Schule'}</h2><div class="dates two">${rows.join('')}</div>`);
  }

  // ---------- Countdown ----------

  /** Kalender für den Countdown: eigene Liste oder die Familienkalender und Schultermine. */
  _countCalendars() {
    const c = this._config; const cd = c.countdown;
    if (!cd) return [];
    if (cd.calendars) return cd.calendars.map((x) => (typeof x === 'string' ? x : x.entity)).filter(Boolean);
    return [...new Set([...c.family.map((f) => f.entity), c.school && c.school.dates].filter(Boolean))];
  }

  /** „Darauf freuen wir uns“: bis zu drei Kacheln, der nächste Anlass links. Ohne Anlass bleibt der Bereich weg. */
  _renderCountdown() {
    const el = this.shadowRoot.getElementById('countdown');
    if (!el) return;
    const c = this._config; const now = new Date();
    const cd = c.countdown && typeof c.countdown === 'object' ? c.countdown : {};
    const list = c.countdown ? countdownList(this._cal.count || [], cd.items || [], now, cd.words || [], Math.min(3, Number(cd.max) || 3)) : [];
    // Fehlende Kalender nur melden, wenn sie eigens für den Countdown eingetragen sind (die anderen melden Familie und Schule)
    const failed = cd.calendars ? this._cal.countFailed || [] : [];
    el.style.display = list.length || failed.length ? '' : 'none';
    if (list.length || failed.length) {
      const day = (d) => `${WD[d.getDay()]} ${ddmm(d)}`;
      // „noch 12-mal schlafen“ samt Punkten bekommt der nächste kommende Anlass, seine Kachel ist dafür breiter.
      const sleep = list.find((e) => e.days > 0 && e.days <= 14);
      const cols = list.map((e) => `minmax(0,${e === sleep ? 1.4 : e.days === 0 ? 1.2 : 1}fr)`).join(' ');
      const tiles = list.map((e) => {
        const multi = e.last > e.start; const icon = SVG(COUNT_ICONS[e.kind]).replace('width="24" height="24"', 'width="32" height="32"');
        if (e.days === 0) {
          const first = +e.start === +startOfDay(now);
          const sub = multi ? `bis ${day(e.last)}` : e.kind === 'birthday' ? 'Alles Gute zum Geburtstag!' : 'Heute ist es so weit';
          return `<div class="cd now"><span class="ci">${icon}</span><div class="tx"><div class="n">${first ? 'Heute' : 'Jetzt'}: ${esc(e.title)}</div><div class="u">${sub}</div></div></div>`;
        }
        const soon = e.days <= 14;
        const sub = e === sleep ? `noch ${e.days}-mal schlafen` : `${multi ? 'ab' : 'am'} ${day(e.start)}`;
        return `<div class="cd${soon ? ' soon' : ''}${e === sleep ? ' sleep' : ''}"><span class="ci">${icon}</span><span class="big">${e.days}</span><div class="tx"><div class="n">${esc(e.title)}</div><div class="u">${sub}</div>${e === sleep ? `<div class="dots">${'<i></i>'.repeat(e.days)}</div>` : ''}</div></div>`;
      }).join('');
      const right = failed.length ? `<span class="hint" style="font-size:12px">${esc(failed.join(', '))} fehlt</span>` : '<span class="mu">Tage bis dahin</span>';
      this._set('countdown', `<div class="hd"><h2>Darauf freuen wir uns</h2>${right}</div>${list.length ? `<div class="cds" lang="de" style="grid-template-columns:${cols}">${tiles}</div>` : ''}`);
    }
    this._fitBottom();
  }

  /** Nur KiTa eingetragen: Termine als Liste über die ganze Breite. */
  _renderKitaOnly(k, title) {
    const p = this._calProblem('kita', 'KiTa-Kalender');
    if (p) { this._set('school', `<div class="hd"><h2>${title}</h2></div><div class="msg hint">${esc(p)}</div>`); return; }
    if (this._cal.kita === undefined) { this._set('school', `<div class="hd"><h2>${title}</h2></div><div class="msg">Termine werden geladen …</div>`); return; }
    const now = new Date(); const until = addDays(startOfDay(now), Number(k.days) || 21);
    const list = this._cal.kita.filter((e) => e.end > now && e.start < until).sort((a, b) => a.start - b.start).slice(0, Number(k.max) || 6);
    const rows = list.length ? list.map((e) => {
      const d = Math.max(0, dayDiff(e.start, now));
      const sub = e.allDay ? 'ganztägig' : `${hhmm(e.start)}${e.end > e.start ? `–${hhmm(e.end)}` : ''}`;
      return `<div class="date"><div class="cal"><span>${WD[e.start.getDay()].toUpperCase()}</span><b>${e.start.getDate()}</b></div>
<div style="flex:1;min-width:0"><div class="ti">${esc(e.title)}</div><div class="su">${esc(sub)}</div></div><span class="chip${d <= 1 ? ' warn' : ''}">${d === 0 && e.note ? esc(e.note) : untilWord(d)}</span></div>`;
    }).join('') : '<div class="msg">Nichts Besonderes in den nächsten Wochen</div>';
    this._set('school', `<div class="hd"><h2>${title}</h2></div><div class="dates">${rows}</div>`);
  }

  // ---------- KiTa ----------

  // ---------- Ladestand ----------

  _renderBatteries() {
    const c = this._config;
    if (!c.batteries.length) { const b = this.shadowRoot.getElementById('batteries'); if (b) b.style.display = 'none'; this._fitBottom(); return; }
    const items = c.batteries.map((b) => {
      const s = this._state(b.entity); const v = this._number(b.entity);
      return { name: b.name || (s && s.attributes.friendly_name) || b.entity, v, st: batteryState(v), missing: !s };
    });
    // Nur zeigen, wenn ein Gerät fast leer (rot) ist; Geräte ohne Wert sind meist nur gerade nicht erreichbar und bleiben aus.
    const show = c.batteries_always ? items : items.filter((i) => i.st === 'bad');
    const el = this.shadowRoot.getElementById('batteries');
    if (el) el.style.display = show.length ? '' : 'none';
    this._fitBottom();
    if (!show.length) return;
    const low = items.filter((i) => i.st === 'bad');
    const chip = low.length ? `<span class="chip bad cut" style="max-width:200px">${esc(low.map((i) => i.name).join(', '))} laden</span>` : '';
    const color = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', none: 'var(--line)' };
    const rows = show.slice(0, 4).map((i) => `<div class="bat"><span class="n">${esc(i.name)}</span><div class="meter"><i style="width:${i.v == null ? 0 : Math.max(2, Math.min(100, i.v))}%;background:${color[i.st]}"></i></div>
<span class="v"${i.st === 'bad' ? ' style="color:var(--bad-text)"' : ''}>${i.missing ? '<span class="hint" style="font-size:11px">fehlt</span>' : i.v == null ? '–' : `${Math.round(i.v)} %`}</span></div>`).join('');
    this._set('batteries', `<div class="hd" style="min-height:22px"><h2>Akkus</h2>${chip}</div><div class="bats">${rows}</div>`);
  }

  // ---------- Warnungen (NINA) ----------

  /**
   * Aktive NINA-Warnungen: [{ id, headline, level (1 gering … 4 extrem), expires, sender }], schwerste zuerst.
   * Neuere NINA-Versionen legen Überschrift, Schwere usw. als eigene Sensoren am selben Gerät ab, ältere als Attribute.
   */
  _warnings() {
    const c = this._config; const hass = this._hass;
    if (!c.warnings || !hass) return [];
    const reg = hass.entities || {};
    let ids;
    if (Array.isArray(c.warnings)) ids = c.warnings;
    else ids = Object.keys(hass.states).filter((id) => id.startsWith('binary_sensor.') && ((reg[id] && reg[id].platform === 'nina') || /(^|_)(nina|warnung|warning)_\d+$/.test(id.split('.')[1])));
    const LEVEL = { extreme: 4, severe: 3, moderate: 2, minor: 1 };
    // Alle Warnungen einer Region hängen am selben Gerät. Die Nummer in der ID sagt, was zusammengehört.
    const slot = (id) => (/(?:warnung|warning)_(\d+)/.exec(id) || /_(\d+)$/.exec(id) || [])[1];
    const sibling = (id, keys) => {
      const dev = reg[id] && reg[id].device_id;
      if (!dev) return undefined;
      const hits = Object.keys(reg).filter((e) => e !== id && reg[e].device_id === dev && keys.some((k) => (reg[e].translation_key || '') === k || e.includes(k)));
      const hit = hits.find((e) => slot(e) === slot(id)) || (hits.length === 1 && !slot(hits[0]) ? hits[0] : undefined);
      const st = hit && hass.states[hit];
      return st && !BAD_STATES.includes(st.state) ? st.state : undefined;
    };
    return ids.map((id) => {
      const st = hass.states[id];
      if (!st || st.state !== 'on') return null;
      const a = st.attributes || {};
      const headline = a.headline || sibling(id, ['headline', 'uberschrift']) || a.friendly_name || 'Warnung';
      const sev = String(a.severity || sibling(id, ['severity', 'schwere']) || '').toLowerCase();
      const exp = a.expires || sibling(id, ['expires', 'ablauf']);
      const expires = exp ? new Date(exp) : null;
      return { id, headline, level: LEVEL[sev] || 1, expires: expires && !Number.isNaN(+expires) ? expires : null, sender: a.sender || sibling(id, ['sender', 'absender']) || '' };
    }).filter(Boolean).sort((x, y) => y.level - x.level);
  }

  // ---------- Einkauf ----------

  /** To-do-Liste fürs Einkaufen: eingetragen oder selbst gesucht (Name enthält Einkauf, Bring oder Shopping). */
  _shoppingEntity() {
    const c = this._config; const hass = this._hass;
    if (!c.shopping || !hass) return '';
    if (c.shopping !== 'auto') return c.shopping;
    const ids = Object.keys(hass.states).filter((id) => id.startsWith('todo.'));
    const reg = hass.entities || {};
    return ids.find((id) => reg[id] && reg[id].platform === 'bring')
      || ids.find((id) => /einkauf|bring|shopping/i.test(`${id} ${hass.states[id].attributes.friendly_name || ''}`)) || '';
  }

  _renderShopping() {
    const c = this._config;
    const el = this.shadowRoot.getElementById('shopping');
    const ent = this._shoppingEntity();
    const st = this._state(ent);
    let html = '';
    // Nur zeigen, wenn etwas auf der Liste steht (oder eine fest eingetragene Liste fehlt).
    if (c.shopping && c.shopping !== 'auto' && !st) html = '<div class="hd" style="min-height:22px"><h2>Einkauf</h2></div><div class="items hint">Einkaufsliste nicht gefunden</div>';
    else if (st && this._shop === 'error') html = '<div class="hd" style="min-height:22px"><h2>Einkauf</h2></div><div class="items hint">Einkaufsliste nicht lesbar</div>';
    else if (st) {
      const n = Array.isArray(this._shop) ? this._shop.length : num(st.state);
      const items = Array.isArray(this._shop) ? this._shop : [];
      if (n) html = `<div class="hd" style="min-height:22px"><h2>Einkauf</h2><span class="chip warn">${n} ${n === 1 ? 'Sache' : 'Sachen'}</span></div><div class="items">${esc(items.join(', ') || 'wird geladen …')}</div>`;
    }
    if (el) el.style.display = html ? '' : 'none';
    if (html) this._set('shopping', html);
    this._fitBottom();
  }

  /** Untere Zeile (Akkus, Einkauf) ausblenden, wenn beide leer sind; der Schulblock bekommt dann den Platz. */
  _fitBottom() {
    const row = this.shadowRoot.querySelector('.brow');
    if (!row) return;
    const any = [...row.children].some((x) => x.style.display !== 'none');
    row.style.display = any ? '' : 'none';
    // Stehen Countdown und untere Zeile beide da, passen nur drei Zeilen Termine in den Schulblock.
    const count = this.shadowRoot.getElementById('countdown');
    const tight = any && !!count && count.style.display !== 'none';
    if (tight !== this._tight) { this._tight = tight; this._renderSchool(); }
  }

  // ---------- Woche ----------

  _renderWeek() {
    const c = this._config; const now = new Date(); const today = startOfDay(now);
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    const lessons = Array.isArray(this._cal.lessons) ? this._cal.lessons : [];
    const dates = Array.isArray(this._cal.dates) ? this._cal.dates : [];
    const others = [...(Array.isArray(this._cal.family) ? this._cal.family : []), ...(Array.isArray(this._cal.kita) ? this._cal.kita : [])];
    const cells = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      const sd = schoolDay(lessons, day);
      const allDayDates = eventsForDay(dates, day).filter((e) => e.allDay);
      let school = '';
      if (sd) school = `Schule ${hhmm(sd.begin)}–${hhmm(sd.end)}`;
      else if (allDayDates.length) school = allDayDates[0].title;
      else if (c.school && c.school.lessons) school = day.getDay() % 6 === 0 ? '' : 'keine Schule';
      const ev = eventsForDay([...others, ...dates.filter((e) => !e.allDay)], day)[0];
      const isToday = +day === +today;
      return `<div class="day${isToday ? ' today' : ''}"><b>${WD[day.getDay()]} ${day.getDate()}.${isToday ? ' · heute' : ''}</b><span class="s">${esc(school)}</span><span class="e">${ev ? esc(ev.title) : ''}</span></div>`;
    }).join('');
    this._set('week', `<div class="hd" style="min-height:20px"><h2>Diese Woche · KW ${isoWeek(now)}</h2><span class="mu">Schulzeiten und wichtigster Termin</span></div><div class="days">${cells}</div>`);
  }

  // ---------- Bedienung ----------

  _onClick(ev) {
    if (ev.target && ev.target.id === 'ov') { this._closeOv(); return; } // Tipp neben das Fenster schließt es
    const el = ev.target.closest && ev.target.closest('[data-action]');
    if (!el) return;
    if (el.dataset.action === 'variant') {
      this._variant = Number(el.dataset.i) || 0;
      try { localStorage.setItem('ha-start2-card.variant', String(this._variant)); } catch (err) { /* ohne Merken weiter */ }
      this._renderTop(); this._renderRoute();
    }
    if (el.dataset.action === 'map') this._go('map');
    if (el.dataset.action === 'weather') this._go('weather');
    if (el.dataset.action === 'week') this._go('week');
    if (el.dataset.action === 'waste') this._openWaste();
    // Das Warnfenster mit Landkarte kommt aus ha-news-card (ab 0.6.0); ohne sie passiert nichts.
    if (el.dataset.action === 'nina') window.dispatchEvent(new CustomEvent('ha-nina-warnung', { detail: { entity_id: el.dataset.id } }));
    if (el.dataset.action === 'out') this._toggleOut(Number(el.dataset.days));
    if (el.dataset.action === 'close') this._closeOv();
  }

  /**
   * Zu einer anderen Ansicht springen (wie ein Navigations-Tipp in Home Assistant):
   * map = Verkehrskarte, weather = Wetterkarte, week = Kalender-Karte in der Wochenansicht.
   */
  async _go(what) {
    const c = this._config;
    let path = c[`${what}_link`];
    if (path === 'auto') {
      this._paths = this._paths || {};
      if (!this._paths[what]) this._paths[what] = await this._findView(LINK_TYPES[what]);
      path = this._paths[what];
      if (path && what === 'week') path += '?view=week';
    }
    if (!path) return;
    if (/^https?:/.test(path)) { window.open(path, '_blank'); return; }
    window.history.pushState(null, '', path);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  }

  /**
   * Sucht die Ansicht mit einer Karte, deren Typ zu re passt (z. B. custom:traffic-card):
   * zuerst im aktuellen Dashboard, dann in den übrigen Dashboards.
   */
  async _findView(re) {
    const hass = this._hass;
    if (!hass || !hass.callWS) return '';
    const has = (x) => !!x && typeof x === 'object' && (re.test(String(x.type || '')) || Object.values(x).some((v) => (Array.isArray(v) ? v.some(has) : has(v))));
    const look = async (base) => {
      try {
        const cfg = await hass.callWS({ type: 'lovelace/config', url_path: base === 'lovelace' ? null : base });
        const views = (cfg && cfg.views) || [];
        const i = views.findIndex(has);
        return i < 0 ? '' : `/${base}/${views[i].path || i}`;
      } catch (err) { return ''; }
    };
    const here = window.location.pathname.split('/')[1] || 'lovelace';
    const hit = await look(here);
    if (hit) return hit;
    try {
      const list = await hass.callWS({ type: 'lovelace/dashboards/list' });
      for (const d of [{ url_path: 'lovelace' }, ...(list || [])]) {
        if (!d.url_path || d.url_path === here) continue;
        const h = await look(d.url_path);
        if (h) return h;
      }
    } catch (err) { /* nur das aktuelle Dashboard */ }
    return '';
  }
}

if (!customElements.get('ha-start2-card')) customElements.define('ha-start2-card', HaStart2Card);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'ha-start2-card')) {
  window.customCards.push({ type: 'ha-start2-card', name: 'ha-start2-card', description: 'Startkarte fürs Wandpanel: Losfahren, Pendeln, Wetter, Schule, KiTa, Familie, Ladestände und die Woche.' });
}
console.info(`%c ha-start2-card %c ${VERSION} `, 'background:#F2B544;color:#0F1418;font-weight:700', 'background:#16202A;color:#fff');

export { HaStart2Card, parseEvent, eventsForDay, schoolDay, dropRoutine, countDate, countdownList, untilWord, computeRoute, legState, batteryState, wasteDays, weatherHeadline, needUmbrella, isoWeek, VERSION };
