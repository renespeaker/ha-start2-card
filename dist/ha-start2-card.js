/*
 * ha-start2-card – Startseite fürs Wandpanel (Home Assistant).
 * Eine Datei, kein Build-Schritt. Version siehe VERSION.
 *
 * Die Karte ist auf 1280 × 1024 entworfen und wird als Ganzes auf die
 * tatsächlich verfügbare Fläche skaliert, damit nichts abgeschnitten wird.
 */
const VERSION = '0.3.0';
const DESIGN_W = 1280;
const DESIGN_H = 1024;

const DEFAULTS = {
  theme: 'light', // light | dark | auto
  height: 'calc(100vh - var(--header-height, 56px))',
  weather: 'weather.forecast_home',
  sun: 'sun.sun',
  persons: [], // [{ entity, key, color, name }]
  home_status: [], // [{ entity, name }] – „on“ zählt als offen
  camera: '',
  camera_name: 'Haustür',
  door_button: '',
  night_button: '',
  covers: [], // [{ entity, name }]
  cover_note: '',
  batteries: [], // [{ entity, name, key, color }]
  calendars: [], // [{ entity, key, color, name }]
  lanes: null, // [{ key, name, color }] – sonst aus den Kalendern mit Namen
  day_start: 6,
  day_end: 22,
  route: null, // { title, buffer, variants: [{ name, stops: [{ name, info, travel, usual, stay, arrive_by }] }] }
  shopping: '',
  shopping_path: '/todo',
  shopping_max: 8,
  waste_calendar: '', // Kalender der Müllabfuhr; daraus liest die Karte die nächsten Abholungen
  waste: [], // [{ entity, name }] – Sensoren je Tonne, wenn es keinen Kalender gibt
  events: [], // [{ entity, name }]
};
const LISTS = ['persons', 'home_status', 'covers', 'batteries', 'calendars', 'waste', 'events'];

const CONDITIONS = {
  'clear-night': 'Klar', cloudy: 'Bedeckt', exceptional: 'Ausnahmewetter', fog: 'Nebel', hail: 'Hagel',
  lightning: 'Gewitter', 'lightning-rainy': 'Gewitter', partlycloudy: 'Wolkig', pouring: 'Starkregen',
  rainy: 'Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', sunny: 'Sonnig', windy: 'Windig',
  'windy-variant': 'Windig',
};
const COVER_STATES = { open: 'Offen', closed: 'Geschlossen', opening: 'Öffnet', closing: 'Schließt' };
const WEEKDAYS = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
const BAD_STATES = ['unavailable', 'unknown', ''];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const de = (n, digits = 2) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: digits });

function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/** Kalendereintrag aus der HA-API in {start, end, allDay} umrechnen (lokale Zeit). */
function parseEvent(raw, cal) {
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
    title: raw.summary || '(ohne Titel)', info: raw.location || '', start: s.d,
    end: e ? e.d : s.d, allDay: s.allDay, key: cal.key || '', color: cal.color || '#B8C2CC',
  };
}

/** Termine, die den Tag `day` berühren, ganztägige zuerst, dann nach Uhrzeit. */
function eventsForDay(events, day) {
  const from = startOfDay(day); const to = addDays(day, 1);
  return events
    .filter((e) => e.start < to && (e.end > from || (+e.end === +e.start && e.start >= from)))
    .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || a.title.localeCompare(b.title));
}

/** Lage eines Termins im Tagesband als Anteil 0..1; null, wenn er außerhalb liegt. */
function laneBlock(ev, day, startHour, endHour) {
  const from = new Date(startOfDay(day).getTime() + startHour * 3600000);
  const span = (endHour - startHour) * 3600000;
  const a = Math.max(ev.start - from, 0); const b = Math.min(ev.end - from, span);
  if (b <= 0 || a >= span || b <= a) return null;
  return { left: a / span, width: (b - a) / span };
}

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

const dayWord = (n) => (n === 0 ? 'heute' : n === 1 ? 'morgen' : n === 2 ? 'übermorgen' : `in ${n} Tagen`);

/**
 * Pendelroute durchrechnen.
 * stops[i].minutes = Fahrzeit vom vorigen Halt (null = unbekannt), .usual = übliche Fahrzeit,
 * .stay = Aufenthalt am Halt, .arrive_by = "HH:MM" (der erste Halt damit bestimmt die Abfahrt).
 * Ergebnis: Abfahrt, Ankunftszeiten, Gesamtdauer, Verzögerung, ob schon zu spät.
 */
function computeRoute(stops, now, buffer = 5) {
  const out = { depart: null, late: false, total: null, delay: 0, anchor: -1, complete: true, stops: [] };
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
      if (now >= deadline) depart = new Date(planned.getTime() + 86400000); // heute vorbei: Plan für morgen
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
    out.stops.push({ ...s, eta: ok ? new Date(t) : null, slow: s.usual != null && s.minutes != null ? Math.max(0, s.minutes - s.usual) : 0 });
    if (ok && s.stay && i > 0 && i < stops.length - 1) { t += s.stay * 60000; total += s.stay; }
  });
  out.complete = ok; out.total = ok ? total : null;
  out.delay = Math.round(out.delay);
  return out;
}

const STYLE = `
:host{display:block;position:relative;overflow:hidden;box-sizing:border-box;font-family:Inter,Roboto,system-ui,sans-serif;background:var(--bg);
  --bg:#F2F4F6;--card:#FFFFFF;--inner:#EEF1F4;--line:#D9DFE5;--text:#16202A;--muted:#55626E;--border:#B5C0CA;
  --accent:#F2B544;--accent-soft:#FFF4D6;--accent-text:#8A5800;--on-accent:#0F1418;--link:#0B63C5;--good:#1E9E7A;--warn:#C98A00;--bad:#D64545;--cam:#DDE3E8;--rain:#6CB6FF}
:host([data-theme="dark"]){--bg:#0F1418;--card:#182028;--inner:#1F2933;--line:#26313B;--text:#E8EEF2;--muted:#9AA8B4;--border:#33414D;
  --accent-soft:#3A2F12;--accent-text:#F2B544;--link:#6CB6FF;--good:#5FD4B1;--warn:#F2B544;--bad:#FF6B6B;--cam:#0A0E11}
*{box-sizing:border-box}
.stage{position:absolute;left:0;top:0;width:${DESIGN_W}px;height:${DESIGN_H}px;transform-origin:0 0;padding:16px;display:flex;flex-direction:column;gap:12px;
  background:var(--bg);color:var(--text);font-size:13px;line-height:1.3}
header{display:flex;align-items:center;gap:16px;height:56px;flex:none;white-space:nowrap}
.clock{font-size:52px;font-weight:700;letter-spacing:-2px;line-height:1;font-variant-numeric:tabular-nums}
.pill{display:flex;align-items:center;gap:8px;padding:6px 12px;background:var(--card);border-radius:10px}
.pill.soon{background:var(--accent);color:var(--on-accent)}
.pill.today{background:var(--bad);color:#fff}
.pill.soon .mu,.pill.today .mu{color:inherit}
.person{display:flex;align-items:center;gap:8px;padding:5px 12px 5px 5px;background:var(--card);border-radius:999px}
.avatar{flex:none;width:30px;height:30px;border-radius:50%;color:#0F1418;font-weight:700;display:flex;align-items:center;justify-content:center;background-size:cover;background-position:center}
.spacer{flex:1}
.mu{color:var(--muted)}
.s{font-size:11px}
.num{font-weight:700;font-variant-numeric:tabular-nums}
.card{background:var(--card);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0;flex:none}
.card.grow{flex:1;min-height:0;overflow:hidden}
h2{margin:0;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--muted)}
.row{display:flex;align-items:center;gap:8px;min-width:0}
.sb{display:flex;justify-content:space-between;align-items:baseline;gap:8px;min-width:0}
.cut{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chip{flex:none;width:18px;height:18px;border-radius:50%;color:#0F1418;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center}
.tile{background:var(--inner);border-radius:8px;padding:6px 8px;min-width:0}
.hint{color:var(--bad)}
.axis{position:relative;margin-left:64px;height:14px;font-size:11px;color:var(--muted)}
.axis span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.axis span:first-child{transform:none}
.axis span.end{transform:translateX(-100%)}
.lanes{position:relative;display:flex;flex-direction:column;gap:4px}
.lane{display:flex;align-items:center}
.lane .who{width:64px;display:flex;align-items:center;gap:6px;font-weight:600}
.track{position:relative;flex:1;height:26px;border-radius:6px;background:var(--inner)}
.blk{position:absolute;top:2px;bottom:2px;border-radius:5px;color:#0F1418;padding:0 6px;font-size:11px;font-weight:600;line-height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.now{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--bad)}
.allday{padding:0 8px;border-radius:999px;background:var(--accent-soft);font-size:11px}
.stops{display:grid}
.stop{min-width:0;padding-right:10px}
.seg{height:15px;padding-left:22px;font-size:11px}
.dotline{display:flex;align-items:center;height:14px}
.dot{flex:none;width:14px;height:14px;border-radius:50%;border:3px solid var(--text);background:var(--card)}
.bar{flex:1;height:4px;margin-right:-10px}
.cols{flex:1;min-height:0;overflow:hidden;display:grid;gap:12px}
.col{display:flex;flex-direction:column;gap:12px;min-height:0;min-width:0}
.cam{position:relative;flex:1;min-height:110px;border-radius:8px;background:var(--cam);border:1px solid var(--line);overflow:hidden;display:flex;align-items:center;justify-content:center;color:var(--muted)}
.cam img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.live{position:absolute;left:8px;top:8px;z-index:1;display:flex;align-items:center;gap:5px;padding:2px 7px;background:var(--card);color:var(--text);border-radius:999px;font-size:11px}
.live i{width:7px;height:7px;border-radius:50%;background:var(--bad)}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
button{font:inherit;cursor:pointer;color:var(--text);background:transparent;border:1px solid var(--border);border-radius:10px}
button.big{height:46px;font-size:14px;font-weight:600}
button.primary{background:var(--accent);color:var(--on-accent);border:0;font-weight:700}
button.armed{background:var(--bad);color:#fff}
button.sq{width:46px;height:44px;display:flex;align-items:center;justify-content:center}
button.tab{height:44px;padding:0 16px;border-radius:999px;font-weight:600}
button.tab.on{border:0;background:var(--text);color:var(--card)}
button:active{opacity:.7}
.meter{flex:1;height:6px;border-radius:3px;background:var(--line);position:relative;overflow:hidden}
.meter i{position:absolute;top:0;bottom:0;border-radius:3px}
.hours{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;align-items:end;height:92px}
.hours div{display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px}
.hours i{display:block;width:100%;border-radius:3px;background:var(--rain)}
.count{padding:0 8px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-weight:700}
.shop{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}
a.more{display:flex;align-items:center;min-height:44px;font-weight:600;text-decoration:none;color:var(--link);cursor:pointer}
`;

const ICON_UP = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
const ICON_DOWN = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

class HaStart2Card extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._events = null; // null = noch nicht geladen
    this._wasteCal = null;
    this._todo = null;
    this._daily = [];
    this._hourly = [];
    this._sig = {};
    this._timers = [];
    this._unsubs = [];
    this._armed = false;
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
    c.day_start = Math.min(Math.max(Number(c.day_start) || 0, 0), 22);
    c.day_end = Math.min(Math.max(Number(c.day_end) || 24, c.day_start + 2), 24);
    this._config = c;
    this._built = false; this._sig = {}; this._camToken = null;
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
    clearTimeout(this._armTimer);
    this._unsubs.forEach((p) => p.then((u) => u && u()).catch(() => {})); this._unsubs = [];
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    this._started = false;
  }

  _start() {
    if (this._started) return;
    this._started = true;
    this._timers.push(setInterval(() => this._tick(), 10000));
    this._timers.push(setInterval(() => { this._loadCalendars(); this._loadWaste(); }, 5 * 60000));
    this._timers.push(setInterval(() => this._loadTodo(), 2 * 60000));
    this._loadCalendars(); this._loadWaste(); this._loadTodo(); this._subscribeForecast('daily'); this._subscribeForecast('hourly');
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

  async _loadWaste() {
    const c = this._config; const hass = this._hass;
    if (!hass || !c.waste_calendar) return;
    if (!hass.states[c.waste_calendar]) { this._wasteCal = 'missing'; this._renderHeader(); return; }
    const from = startOfDay(new Date()); const to = addDays(from, 35);
    try {
      const raw = await hass.callApi('GET', `calendars/${c.waste_calendar}?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`);
      this._wasteCal = (raw || []).map((e) => parseEvent(e, {})).filter(Boolean);
    } catch (err) { this._wasteCal = 'error'; }
    this._renderHeader();
  }

  /** Nächste Abholungen, früheste zuerst: [{ name, days, text }]. */
  _wasteItems() {
    const c = this._config; const now = new Date(); const today = startOfDay(now);
    const items = [];
    if (Array.isArray(this._wasteCal)) {
      const seen = new Set();
      this._wasteCal.map((e) => ({ name: e.title, days: Math.round((startOfDay(e.start) - today) / 86400000) }))
        .filter((e) => e.days >= 0).sort((a, b) => a.days - b.days)
        .forEach((e) => { if (!seen.has(e.name)) { seen.add(e.name); items.push({ ...e, text: dayWord(e.days) }); } });
    }
    for (const w of c.waste) {
      const s = this._state(w.entity);
      const name = w.name || (s && s.attributes.friendly_name) || w.entity;
      if (!s) { items.push({ name, days: null, text: 'nicht gefunden', missing: true }); continue; }
      if (BAD_STATES.includes(s.state)) { items.push({ name, days: null, text: '–' }); continue; }
      const days = wasteDays(s.state, s.attributes, now);
      items.push({ name, days: days != null && days >= 0 ? days : null, text: days != null && days >= 0 ? dayWord(days) : s.state });
    }
    return items.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  }

  async _loadCalendars() {
    const c = this._config; const hass = this._hass;
    if (!hass || !c.calendars.length) { this._events = []; this._renderDay(); return; }
    const from = startOfDay(new Date()); const to = addDays(from, 2);
    const q = `?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`;
    const failed = [];
    const lists = await Promise.all(c.calendars.map(async (cal) => {
      if (!hass.states[cal.entity]) { failed.push(cal.entity); return []; }
      try {
        const raw = await hass.callApi('GET', `calendars/${cal.entity}${q}`);
        return (raw || []).map((r) => parseEvent(r, cal)).filter(Boolean);
      } catch (err) { failed.push(cal.entity); return []; }
    }));
    this._events = lists.flat(); this._calFailed = failed;
    this._renderDay();
  }

  async _loadTodo() {
    const c = this._config; const hass = this._hass;
    if (!hass || !c.shopping || !hass.states[c.shopping]) { this._todo = null; this._renderShopping(); return; }
    try {
      const res = await hass.callWS({ type: 'todo/item/list', entity_id: c.shopping });
      this._todo = (res.items || []).filter((i) => i.status !== 'completed').map((i) => i.summary);
    } catch (err) { this._todo = null; }
    this._renderShopping();
  }

  _subscribeForecast(type) {
    const c = this._config; const hass = this._hass;
    if (!c.weather || !hass.connection || !hass.states[c.weather]) return;
    try {
      const p = hass.connection.subscribeMessage(
        (msg) => { this[type === 'daily' ? '_daily' : '_hourly'] = msg.forecast || []; this._renderWeather(); this._renderHeader(); },
        { type: 'weather/subscribe_forecast', forecast_type: type, entity_id: c.weather },
      );
      p.catch(() => {});
      this._unsubs.push(p);
    } catch (err) { /* ohne Vorschau weiter */ }
  }

  // ---------- Aufbau ----------

  _build() {
    const c = this._config;
    this.style.height = c.height;
    const sec = (id, on, cls = '') => (on ? `<section class="card ${cls}" id="${id}"></section>` : '');
    const doorRow = c.door_button || c.night_button ? '<div class="two" id="door"></div>' : '';
    const cols = [
      // Reihenfolge der Spalten: Wetter links, Haustür und Rollläden daneben.
      [sec('weather', !!c.weather)],
      [
        c.camera ? `<section class="card grow"><div class="cam"><div class="live"><i></i>Live</div><span id="camhint">${esc(c.camera_name)}</span><img id="cam" alt="Kamera ${esc(c.camera_name)}" hidden></div>${doorRow}</section>`
          : (doorRow ? `<section class="card">${doorRow}</section>` : ''),
        sec('covers', c.covers.length), sec('batteries', c.batteries.length),
      ],
      [sec('events', c.events.length, 'grow')],
      [sec('tomorrow', c.calendars.length), sec('shopping', !!c.shopping)],
    ].map((col) => col.join('')).filter(Boolean);
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
<div class="stage">
  <header id="header"></header>
  <section class="card" id="day" style="gap:6px"></section>
  ${sec('route', !!c.route)}
  <div class="cols" style="grid-template-columns:repeat(${cols.length || 1},minmax(0,1fr))">${cols.map((x) => `<div class="col">${x}</div>`).join('')}</div>
</div>`;
    const img = this.shadowRoot.getElementById('cam');
    if (img) {
      img.addEventListener('load', () => { img.hidden = false; });
      img.addEventListener('error', () => { img.hidden = true; this._camToken = null; this._camRetryAt = Date.now() + 30000; });
    }
    this._built = true;
    this._fit();
  }

  _update() {
    const hass = this._hass; const c = this._config;
    const dark = c.theme === 'dark' || (c.theme === 'auto' && hass.themes && hass.themes.darkMode);
    this.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (!this._built) { this._build(); this._renderDay(); this._renderShopping(); }
    this._renderHeader(); this._renderRoute(); this._renderCamera(); this._renderDoor(); this._renderCovers();
    this._renderBatteries(); this._renderWeather(); this._renderEvents();
    const todoState = c.shopping && hass.states[c.shopping] ? hass.states[c.shopping].state : '';
    if (this._started && todoState !== this._todoState) { this._todoState = todoState; this._loadTodo(); }
  }

  _tick() { if (this._built) { this._renderHeader(); this._renderDay(); this._renderRoute(); } }

  /** innerHTML nur setzen, wenn sich der Inhalt geändert hat. */
  _set(id, html) {
    if (this._sig[id] === html) return;
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    this._sig[id] = html; el.innerHTML = html;
  }

  _state(entity) { return entity ? this._hass.states[entity] : undefined; }

  /** Zahl aus einer Entität oder null, wenn sie fehlt oder keinen Wert hat. */
  _number(entity) {
    const s = this._state(entity);
    if (!s || BAD_STATES.includes(s.state)) return null;
    const v = Number(s.state);
    return Number.isFinite(v) ? v : null;
  }

  _renderHeader() {
    if (!this._built) return;
    const c = this._config; const now = new Date();
    const date = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const sun = this._state(c.sun);
    let sunTxt = '';
    if (sun && sun.attributes.next_rising && sun.attributes.next_setting) {
      sunTxt = ` · Sonne ${hhmm(new Date(sun.attributes.next_rising))} bis ${hhmm(new Date(sun.attributes.next_setting))}`;
    }
    const w = this._state(c.weather);
    let wx = '';
    if (w && !BAD_STATES.includes(w.state)) {
      const t = this._daily[0];
      const range = t && t.templow != null ? `${Math.round(t.templow)}° bis ${Math.round(t.temperature)}°` : '';
      wx = `<div class="pill"><span style="font-size:22px;font-weight:700">${esc(Math.round(Number(w.attributes.temperature)))}°</span><span class="mu">${esc(CONDITIONS[w.state] || w.state)}${range ? `<br>${range}` : ''}</span></div>`;
    }
    let house = '';
    if (c.home_status.length) {
      const open = c.home_status.filter((h) => { const s = this._state(h.entity); return s && s.state === 'on'; })
        .map((h) => h.name || (this._state(h.entity).attributes.friendly_name) || h.entity);
      const missing = c.home_status.filter((h) => !this._state(h.entity)).length;
      const color = open.length ? 'var(--warn)' : 'var(--good)';
      const head = open.length ? `${open.length} offen` : 'Alles zu';
      const sub = open.length ? open.slice(0, 2).join(', ') + (open.length > 2 ? ` +${open.length - 2}` : '') : `${c.home_status.length - missing} Sensoren`;
      house = `<div class="pill"><span style="width:10px;height:10px;border-radius:50%;background:${color}"></span><span><b>${head}</b><br><span class="mu">${esc(sub)}${missing ? ` · <span class="hint">${missing} fehlen</span>` : ''}</span></span></div>`;
    }
    let waste = '';
    if (c.waste_calendar || c.waste.length) {
      const items = this._wasteItems();
      let cls = ''; let main; let sub = '';
      if (this._wasteCal === 'missing' || this._wasteCal === 'error') {
        main = `<b class="hint">${this._wasteCal === 'missing' ? 'Kalender nicht gefunden' : 'Kalender nicht lesbar'}</b>`;
      } else if (!items.length) {
        main = c.waste_calendar && this._wasteCal === null ? '<span class="mu">wird geladen …</span>' : '<b>keine Abholung in Sicht</b>';
      } else {
        const first = items[0];
        const same = first.days == null ? [first] : items.filter((i) => i.days === first.days);
        const rest = items.filter((i) => !same.includes(i))[0];
        cls = first.days === 0 ? ' today' : first.days === 1 ? ' soon' : '';
        main = `<b${first.missing ? ' class="hint"' : ''}>${esc(same.map((i) => i.name).join(' + '))} · ${esc(first.text)}</b>`;
        if (first.days === 1) sub = ' · heute Abend rausstellen';
        else if (rest) sub = ` · danach ${esc(rest.name)} ${esc(rest.text)}`;
      }
      waste = `<div class="pill${cls}"><span><span class="mu s">Müllabfuhr${sub}</span><br>${main}</span></div>`;
    }
    const today = startOfDay(now);
    const persons = c.persons.map((p) => {
      const s = this._state(p.entity); if (!s) return '';
      const name = p.name || s.attributes.friendly_name || p.entity;
      const where = s.state === 'home' ? 'Zuhause' : s.state === 'not_home' ? 'Unterwegs' : s.state;
      const since = new Date(s.last_changed);
      const sinceTxt = since >= today ? ` seit ${hhmm(since)}` : '';
      const pic = s.attributes.entity_picture;
      const av = pic ? `<span class="avatar" style="background-image:url('${esc(pic)}')"></span>`
        : `<span class="avatar" style="background:${esc(p.color || '#B8C2CC')}">${esc(p.key || name[0])}</span>`;
      return `<div class="person">${av}<span><b>${esc(name)}</b><br><span class="mu s">${esc(where + sinceTxt)}</span></span></div>`;
    }).join('');
    this._set('header', `<div class="clock">${hhmm(now)}</div>
<div><div style="font-size:17px;font-weight:600">${esc(date)}</div><div class="mu">KW ${isoWeek(now)}${sunTxt}</div></div>
${wx}${waste}${house}<div class="spacer"></div>${persons}`);
  }

  _lanes() {
    const c = this._config;
    if (Array.isArray(c.lanes)) return c.lanes;
    const seen = new Set();
    return c.calendars.filter((k) => k.name && k.key && !seen.has(k.key) && seen.add(k.key)).map((k) => ({ key: k.key, name: k.name, color: k.color }));
  }

  /** Tagesband für heute und die Liste für morgen. */
  _renderDay() {
    if (!this._built) return;
    const c = this._config; const now = new Date();
    const lanes = this._lanes();
    const span = c.day_end - c.day_start;
    let axis = '';
    for (let h = c.day_start; h <= c.day_end; h += 2) axis += `<span${h + 2 > c.day_end ? ' class="end"' : ''} style="left:${((h - c.day_start) / span) * 100}%">${h} Uhr</span>`;
    const todays = this._events ? eventsForDay(this._events, now) : [];
    const allday = todays.filter((e) => e.allDay).map((e) => `<span class="allday cut">${esc(e.title)}</span>`).join('');
    const rows = lanes.map((l) => {
      const blocks = todays.filter((e) => !e.allDay && e.key === l.key).map((e) => {
        const b = laneBlock(e, now, c.day_start, c.day_end); if (!b) return '';
        return `<div class="blk" style="left:${(b.left * 100).toFixed(2)}%;width:${(b.width * 100).toFixed(2)}%;background:${esc(l.color || e.color)}${e.end < now ? ';opacity:.55' : ''}" title="${esc(e.title)}">${esc(e.title)}</div>`;
      }).join('');
      return `<div class="lane"><div class="who"><span class="chip" style="background:${esc(l.color || '#B8C2CC')}">${esc(l.key)}</span><span class="cut">${esc(l.name)}</span></div><div class="track">${blocks}</div></div>`;
    }).join('');
    const nowFrac = (now.getHours() + now.getMinutes() / 60 - c.day_start) / span;
    const nowLine = nowFrac >= 0 && nowFrac <= 1 && lanes.length ? `<div class="now" style="left:calc(64px + (100% - 64px) * ${nowFrac.toFixed(4)})"></div>` : '';
    let note = '';
    if (!c.calendars.length) note = '<span class="mu s">Keine Kalender eingetragen</span>';
    else if (this._events === null) note = '<span class="mu s">Termine werden geladen …</span>';
    else if (this._calFailed && this._calFailed.length) note = `<span class="hint s cut">Nicht geladen: ${esc(this._calFailed.join(', '))}</span>`;
    this._set('day', `<div class="row"><h2>Tagesverlauf heute</h2>${allday}<span class="spacer"></span>${note}</div>
${lanes.length ? `<div class="axis">${axis}</div><div class="lanes">${rows}${nowLine}</div>` : ''}`);

    if (!c.calendars.length) return;
    const tomorrow = addDays(now, 1);
    const list = this._events ? eventsForDay(this._events, tomorrow) : [];
    const body = this._events === null ? '<div class="mu">Termine werden geladen …</div>' : list.length ? list.map((e) => {
      const time = e.allDay ? 'ganzt.' : e.start < startOfDay(tomorrow) ? '…' : hhmm(e.start);
      return `<div class="row" style="align-items:flex-start"><span class="num" style="width:38px;flex:none">${time}</span><span class="chip" style="background:${esc(e.color)}">${esc(e.key)}</span><span style="flex:1;min-width:0"><b>${esc(e.title)}</b>${e.info ? ` <span class="mu">${esc(e.info)}</span>` : ''}</span></div>`;
    }).join('') : '<div class="mu">Keine Termine</div>';
    this._set('tomorrow', `<div class="sb"><h2>Morgen</h2><span class="mu s">${WEEKDAYS[tomorrow.getDay()]}, ${pad(tomorrow.getDate())}.${pad(tomorrow.getMonth() + 1)}.</span></div>${body}`);
  }

  _renderRoute() {
    const c = this._config; if (!c.route || !this._built) return;
    const variants = c.route.variants;
    const v = variants[this._variant] || variants[0];
    const stops = v.stops.map((s, i) => {
      let minutes = null;
      if (i > 0) minutes = typeof s.travel === 'number' ? s.travel : this._number(s.travel);
      return { name: s.name || `Halt ${i + 1}`, info: s.info || '', minutes, usual: s.usual != null ? Number(s.usual) : null, stay: Number(s.stay) || 0, arrive_by: s.arrive_by };
    });
    const r = computeRoute(stops, new Date(), c.route.buffer != null ? Number(c.route.buffer) : 5);
    const tabs = variants.length > 1 ? variants.map((x, i) => `<button class="tab${i === this._variant ? ' on' : ''}" data-action="variant" data-i="${i}">${esc(x.name || `Variante ${i + 1}`)}</button>`).join('') : '';
    let head; const parts = [];
    if (!r.complete) { head = '<b class="hint" style="font-size:15px">Fahrzeit fehlt</b>'; parts.push('mindestens ein Fahrzeit-Sensor liefert keinen Wert'); }
    else {
      head = r.late ? '<b class="hint" style="font-size:15px">Jetzt losfahren</b>'
        : `<b style="font-size:15px">${r.anchor > 0 ? (+startOfDay(r.depart) > +startOfDay(new Date()) ? 'Morgen losfahren bis' : 'Losfahren bis') : 'Abfahrt jetzt'} ${hhmm(r.depart)}</b>`;
      parts.push(`${Math.round(r.total)} min gesamt`);
      if (r.anchor > 0) {
        const a = r.stops[r.anchor];
        const [h, m] = a.arrive_by.split(':').map(Number);
        const tooLate = r.late && (a.eta.getHours() * 60 + a.eta.getMinutes()) > h * 60 + m;
        parts.push(`${a.name} ${hhmm(a.eta)}${tooLate ? ' (zu spät)' : ''}, Ziel ${a.arrive_by}`);
      }
      if (r.delay > 0) parts.push(`+${r.delay} min Verzögerung`);
    }
    const cells = r.stops.map((s, i) => {
      const next = r.stops[i + 1];
      let seg = ''; let color = 'transparent'; let txt = 'var(--muted)';
      if (next) {
        if (next.minutes == null) { seg = 'keine Daten'; color = 'var(--line)'; txt = 'var(--bad)'; }
        else {
          seg = `${Math.round(next.minutes)} min${next.slow >= 1 ? ` · +${Math.round(next.slow)}` : ''}`;
          color = next.slow >= 10 ? 'var(--bad)' : next.slow >= 3 ? 'var(--warn)' : 'var(--good)';
          if (next.slow >= 3) txt = 'var(--accent-text)';
        }
      }
      return `<div class="stop"><div class="seg num" style="color:${txt}">${seg}</div>
<div class="dotline"><span class="dot"></span><span class="bar" style="background:${color}"></span></div>
<div class="num" style="margin-top:4px;font-size:15px">${s.eta ? hhmm(s.eta) : '–'}</div>
<div class="cut" style="font-weight:600">${esc(s.name)}</div><div class="mu s cut">${esc(s.info)}</div></div>`;
    }).join('');
    this._set('route', `<div class="row" style="gap:10px"><h2>${esc(c.route.title || 'Pendelroute')}</h2>${tabs}<span class="spacer"></span>
<div style="text-align:right">${head}<br><span class="mu s">${esc(parts.join(' · '))}</span></div></div>
<div class="stops" style="grid-template-columns:repeat(${r.stops.length},minmax(0,1fr))">${cells}</div>`);
  }

  _renderCamera() {
    const c = this._config; const img = this.shadowRoot.getElementById('cam');
    if (!img) return;
    const s = this._state(c.camera);
    const hint = this.shadowRoot.getElementById('camhint');
    if (!s || s.state === 'unavailable') { img.hidden = true; hint.textContent = `${c.camera_name}: Kamera nicht erreichbar`; return; }
    hint.textContent = c.camera_name;
    // Der Stream läuft mit dem Token weiter, mit dem er gestartet wurde; neu setzen nur nach einem Fehler.
    if (!this._camToken && s.attributes.access_token && Date.now() >= (this._camRetryAt || 0)) {
      this._camToken = s.attributes.access_token;
      img.src = `/api/camera_proxy_stream/${c.camera}?token=${encodeURIComponent(this._camToken)}`;
    }
  }

  _renderDoor() {
    const c = this._config;
    const door = c.door_button ? `<button class="big primary${this._armed ? ' armed' : ''}" data-action="door">${this._armed ? 'Nochmal tippen' : 'Tür öffnen'}</button>` : '';
    const night = c.night_button ? '<button class="big" data-action="night">Nachtsicht</button>' : '';
    this._set('door', door + night);
  }

  _renderCovers() {
    const c = this._config; if (!c.covers.length) return;
    const rows = c.covers.map((cv, i) => {
      const s = this._state(cv.entity);
      const name = cv.name || (s && s.attributes.friendly_name) || cv.entity;
      let txt = '<span class="hint">nicht gefunden</span>';
      if (s) {
        const pos = s.attributes.current_position;
        txt = esc(COVER_STATES[s.state] || s.state) + (s.state === 'open' && pos != null ? ` · ${esc(pos)} %` : '');
      }
      return `<div class="row"><div style="flex:1;min-width:0"><b>${esc(name)}</b><br><span class="mu">${txt}</span></div>
<button class="sq" data-action="cover" data-i="${i}" data-dir="open" aria-label="${esc(name)} öffnen">${ICON_UP}</button>
<button class="sq" data-action="cover" data-i="${i}" data-dir="close" aria-label="${esc(name)} schließen">${ICON_DOWN}</button></div>`;
    }).join('');
    this._set('covers', `<h2>Rollläden</h2>${rows}${c.cover_note ? `<div class="mu s">${esc(c.cover_note)}</div>` : ''}`);
  }

  _renderBatteries() {
    const c = this._config; if (!c.batteries.length) return;
    const rows = c.batteries.map((b) => {
      const s = this._state(b.entity); const v = this._number(b.entity);
      const color = v == null ? 'var(--line)' : v < 20 ? 'var(--bad)' : v < 50 ? 'var(--warn)' : 'var(--good)';
      const name = b.name || (s && s.attributes.friendly_name) || b.entity;
      return `<div class="row">${b.key ? `<span class="chip" style="background:${esc(b.color || '#B8C2CC')}">${esc(b.key)}</span>` : ''}
<span class="cut" style="width:88px;flex:none">${esc(name)}</span>
<div class="meter"><i style="left:0;width:${v == null ? 0 : Math.max(0, Math.min(100, v))}%;background:${color}"></i></div>
<span class="num" style="width:40px;text-align:right">${v == null ? '–' : `${Math.round(v)} %`}</span></div>`;
    }).join('');
    this._set('batteries', `<h2>Ladestände</h2>${rows}`);
  }

  _renderWeather() {
    const c = this._config; if (!c.weather || !this._built) return;
    const w = this._state(c.weather);
    if (!w) { this._set('weather', '<h2>Wetter</h2><div class="hint">Wetter-Entität nicht gefunden</div>'); return; }
    const a = w.attributes;
    const next = this._hourly[0];
    const tiles = [
      ['Wind', a.wind_speed != null ? de(a.wind_speed, 0) : null, a.wind_speed_unit || 'km/h'],
      ['Regen', next && next.precipitation_probability != null ? `${Math.round(next.precipitation_probability)} %` : null],
      ['Feuchte', a.humidity != null ? `${Math.round(a.humidity)} %` : null],
      ['Druck', a.pressure != null ? de(a.pressure, 0) : null],
    ].filter((t) => t[1] != null).map(([k, v, unit]) => `<div class="tile"><div class="mu s">${k}</div><div class="num cut">${esc(v)}${unit ? ` <span class="mu s" style="font-weight:400">${esc(unit)}</span>` : ''}</div></div>`).join('');
    const hours = this._hourly.slice(0, 8).map((f) => {
      const p = f.precipitation_probability;
      return `<div><span class="num">${Math.round(f.temperature)}°</span><i style="height:${p == null ? 3 : Math.max(3, Math.round(p * 0.4))}px${p == null ? ';background:var(--line)' : ''}"></i><span class="mu">${p == null ? '–' : `${Math.round(p)}%`}</span><span class="mu">${new Date(f.datetime).getHours()}</span></div>`;
    }).join('');
    const days = this._daily.slice(1, 6);
    const lows = days.map((d) => (d.templow != null ? d.templow : d.temperature));
    const min = Math.min(...lows); const max = Math.max(...days.map((d) => d.temperature)); const range = Math.max(1, max - min);
    const daily = days.map((d, i) => `<div class="row"><span style="width:28px;font-weight:600;flex:none">${WEEKDAYS[new Date(d.datetime).getDay()]}</span><span class="mu cut" style="flex:1">${esc(CONDITIONS[d.condition] || d.condition || '')}</span>
<span class="mu num">${Math.round(lows[i])}°</span><div class="meter" style="flex:none;width:70px"><i style="left:${((lows[i] - min) / range) * 100}%;width:${Math.max(4, ((d.temperature - lows[i]) / range) * 100)}%;background:var(--accent)"></i></div><span class="num" style="width:26px;text-align:right">${Math.round(d.temperature)}°</span></div>`).join('');
    this._set('weather', `<h2>Wetter</h2>
${tiles ? `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${tiles}</div>` : ''}
${hours ? `<div class="hours">${hours}</div><div class="mu s">Balken: Regenwahrscheinlichkeit je Stunde</div>` : ''}${daily}`);
  }

  _renderShopping() {
    if (!this._built) return;
    const c = this._config; if (!c.shopping) return;
    const items = this._todo;
    let body;
    if (items === null) body = `<div class="mu">${this._hass && this._state(c.shopping) ? 'Liste wird geladen …' : '<span class="hint">Liste nicht gefunden</span>'}</div>`;
    else if (!items.length) body = '<div class="mu">Nichts zu besorgen</div>';
    else {
      const rest = items.length - c.shopping_max;
      body = `<div class="shop">${items.slice(0, c.shopping_max).map((t) => `<span class="cut">${esc(t)}</span>`).join('')}</div>${rest > 0 ? `<div class="mu">und ${rest} weitere</div>` : ''}`;
    }
    const count = items && items.length ? `<span class="count">${items.length}</span>` : '';
    this._set('shopping', `<div class="sb"><h2>Bitte einkaufen</h2>${count}</div>${body}
${c.shopping_path ? '<a class="more" role="link" tabindex="0" data-action="nav" data-path="shopping_path">Ganze Liste öffnen</a>' : ''}`);
  }

  _renderEvents() {
    const list = this._config.events; if (!list.length) return;
    const today = startOfDay(new Date());
    const rows = list.map((it) => {
      const s = this._state(it.entity);
      return { name: it.name || (s && s.attributes.friendly_name) || it.entity, at: s ? new Date(s.last_changed) : null, missing: !s };
    }).sort((a, b) => (b.at || 0) - (a.at || 0)).map((r) => {
      const t = !r.at ? '–' : r.at >= today ? hhmm(r.at) : `${pad(r.at.getDate())}.${pad(r.at.getMonth() + 1)}.`;
      return `<div class="row"><span class="mu num" style="width:40px;flex:none">${t}</span><span class="cut" style="flex:1">${esc(r.name)}</span>${r.missing ? '<span class="hint s">nicht gefunden</span>' : ''}</div>`;
    }).join('');
    this._set('events', `<h2>Rund ums Haus</h2>${rows}`);
  }

  // ---------- Bedienung ----------

  _onClick(ev) {
    const el = ev.target.closest && ev.target.closest('[data-action]');
    if (!el) return;
    const c = this._config; const hass = this._hass; const a = el.dataset.action;
    if (a === 'door') {
      // Zweimal tippen, damit die Tür nicht versehentlich aufgeht.
      if (!this._armed) {
        this._armed = true;
        this._armTimer = setTimeout(() => { this._armed = false; this._renderDoor(); }, 4000);
      } else {
        clearTimeout(this._armTimer); this._armed = false;
        hass.callService('button', 'press', { entity_id: c.door_button });
      }
      this._renderDoor();
    } else if (a === 'night') {
      hass.callService('button', 'press', { entity_id: c.night_button });
    } else if (a === 'cover') {
      const cv = c.covers[Number(el.dataset.i)];
      if (cv) hass.callService('cover', el.dataset.dir === 'open' ? 'open_cover' : 'close_cover', { entity_id: cv.entity });
    } else if (a === 'variant') {
      this._variant = Number(el.dataset.i) || 0;
      try { localStorage.setItem('ha-start2-card.variant', String(this._variant)); } catch (err) { /* ohne Merken weiter */ }
      this._renderRoute();
    } else if (a === 'nav') {
      const path = c[el.dataset.path];
      if (path) { history.pushState(null, '', path); window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true })); }
    }
  }
}

if (!customElements.get('ha-start2-card')) customElements.define('ha-start2-card', HaStart2Card);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'ha-start2-card')) {
  window.customCards.push({ type: 'ha-start2-card', name: 'ha-start2-card', description: 'Startseite fürs Wandpanel: Tagesverlauf, Pendelroute, Müllabfuhr, Haustür, Rollläden, Wetter, Einkauf.' });
}
console.info(`%c ha-start2-card %c ${VERSION} `, 'background:#F2B544;color:#0F1418;font-weight:700', 'background:#16202A;color:#fff');

export { HaStart2Card, parseEvent, eventsForDay, laneBlock, computeRoute, wasteDays, isoWeek, VERSION };
