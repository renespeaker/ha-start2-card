/*
 * ha-start2-card – Startseite fürs Wandpanel (Home Assistant).
 * Eine Datei, kein Build-Schritt. Version siehe VERSION.
 */
const VERSION = '0.1.0';

const DEFAULTS = {
  theme: 'light', // light | dark | auto
  height: 'calc(100vh - var(--header-height, 56px))',
  weather: 'weather.forecast_home',
  persons: [], // [{ entity, key, color, name }]
  camera: '',
  camera_name: 'Haustür',
  door_button: '',
  night_button: '',
  covers: [], // [{ entity, name }]
  batteries: [], // [{ entity, name, key, color }]
  calendars: [], // [{ entity, key, color, name }]
  calendar_title: 'Termine',
  days: 2,
  shopping: '',
  shopping_path: '/todo',
  shopping_max: 5,
  waste: [], // [{ entity, name }]
  events: [], // [{ entity, name }]
  travel: [], // [{ entity, name }]
  traffic_path: '',
};

const CONDITIONS = {
  'clear-night': 'Klar', cloudy: 'Bedeckt', exceptional: 'Ausnahmewetter', fog: 'Nebel', hail: 'Hagel',
  lightning: 'Gewitter', 'lightning-rainy': 'Gewitter', partlycloudy: 'Wolkig', pouring: 'Starkregen',
  rainy: 'Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', sunny: 'Sonnig', windy: 'Windig',
  'windy-variant': 'Windig',
};
const COVER_STATES = { open: 'Offen', closed: 'Geschlossen', opening: 'Öffnet', closing: 'Schließt' };
const WEEKDAYS = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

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

const STYLE = `
:host{display:block;box-sizing:border-box;font-family:Inter,Roboto,system-ui,sans-serif;font-size:14px;line-height:1.35;
  --bg:#F2F4F6;--card:#FFFFFF;--inner:#EEF1F4;--line:#D9DFE5;--text:#16202A;--muted:#55626E;--border:#B5C0CA;
  --accent:#F2B544;--accent-text:#8A5800;--on-accent:#0F1418;--link:#0B63C5;--good:#1E9E7A;--warn:#C98A00;--bad:#D64545;--cam:#DDE3E8}
:host([data-theme="dark"]){--bg:#0F1418;--card:#182028;--inner:#1F2933;--line:#26313B;--text:#E8EEF2;--muted:#9AA8B4;--border:#33414D;
  --accent-text:#F2B544;--link:#6CB6FF;--good:#5FD4B1;--warn:#F2B544;--bad:#FF6B6B;--cam:#0A0E11}
*{box-sizing:border-box}
.root{height:100%;min-height:600px;padding:20px;display:flex;flex-direction:column;gap:16px;background:var(--bg);color:var(--text)}
header{display:flex;align-items:center;gap:24px;flex:none;flex-wrap:wrap}
.clock{font-size:64px;font-weight:700;letter-spacing:-2px;line-height:1;font-variant-numeric:tabular-nums}
.date{font-size:20px;font-weight:600}
.muted{color:var(--muted)}
.small{font-size:12px}
.wx{display:flex;align-items:center;gap:12px;padding:10px 16px;background:var(--card);border-radius:14px}
.wx b{font-size:28px;font-weight:600}
.spacer{flex:1}
.persons{display:flex;gap:10px}
.person{display:flex;align-items:center;gap:10px;padding:8px 14px 8px 8px;background:var(--card);border-radius:999px}
.avatar{width:36px;height:36px;border-radius:50%;color:#0F1418;font-weight:700;display:flex;align-items:center;justify-content:center;background-size:cover;background-position:center}
.grid{flex:1;min-height:0;display:grid;gap:16px}
.col{display:flex;flex-direction:column;gap:16px;min-height:0}
section{background:var(--card);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:10px;min-width:0}
section.grow{flex:1;min-height:0}
h2{margin:0;font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:var(--muted)}
.row{display:flex;align-items:center;gap:10px}
.between{display:flex;justify-content:space-between;gap:10px}
.cam{position:relative;flex:1;min-height:200px;border-radius:10px;background:var(--cam);border:1px solid var(--line);overflow:hidden;display:flex;align-items:center;justify-content:center;color:var(--muted)}
.cam img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.live{position:absolute;left:10px;top:10px;z-index:1;display:flex;align-items:center;gap:6px;padding:3px 8px;background:var(--card);color:var(--text);border-radius:999px;font-size:12px}
.live i{width:8px;height:8px;border-radius:50%;background:#FF6B6B}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
button{font:inherit;cursor:pointer;color:var(--text);background:transparent;border:1px solid var(--border);border-radius:12px}
button.big{height:56px;font-size:16px;font-weight:600}
button.primary{background:var(--accent);color:var(--on-accent);border:0;font-weight:700}
button.armed{background:var(--bad);color:#fff}
button.sq{width:52px;height:48px;display:flex;align-items:center;justify-content:center}
button:active{opacity:.7}
.name{font-weight:600;font-size:16px}
.chip{flex:none;width:20px;height:20px;border-radius:50%;color:#0F1418;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
.bar{flex:1;height:8px;border-radius:4px;background:var(--line)}
.bar i{display:block;height:8px;border-radius:4px}
.pct{width:44px;text-align:right;font-weight:600}
.legend{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
.days{flex:1;min-height:0;display:grid;gap:16px;align-content:start;overflow-y:auto}
.day{display:flex;flex-direction:column;gap:8px;min-width:0}
.dayhead{display:flex;align-items:baseline;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.dayhead b{font-size:22px}
.dayhead.today b{color:var(--accent-text)}
.ev{display:flex;gap:8px;padding:11px 12px;border-radius:10px;background:var(--inner)}
.ev.past{opacity:.65}
.ev .t{width:42px;flex:none;font-weight:600;font-variant-numeric:tabular-nums}
.ev .x{min-width:0}
.ev .x div{overflow:hidden;text-overflow:ellipsis}
.fc{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.fc div{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 0;border-radius:10px;background:var(--inner)}
.fc b{font-size:18px}
.count{padding:2px 10px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-weight:700}
a.more{display:flex;align-items:center;min-height:44px;font-weight:600;text-decoration:none;color:var(--link);cursor:pointer}
.tm{width:42px;flex:none;color:var(--muted);font-variant-numeric:tabular-nums}
.hint{color:var(--bad)}
@media (max-width:1100px){.root{height:auto}.grid{grid-template-columns:minmax(0,1fr) !important}.cam{min-height:240px;flex:none;aspect-ratio:16/10}.days{overflow:visible}}
`;

const ICON_UP = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
const ICON_DOWN = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

class HaStart2Card extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._events = null; // null = noch nicht geladen
    this._todo = null;
    this._forecast = [];
    this._sig = {};
    this._timers = [];
    this._armed = false;
    this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
  }

  static getStubConfig() { return {}; }

  setConfig(config) {
    if (config && typeof config !== 'object') throw new Error('Ungültige Konfiguration');
    this._config = { ...DEFAULTS, ...(config || {}) };
    for (const k of ['persons', 'covers', 'batteries', 'calendars', 'waste', 'events', 'travel']) {
      if (!Array.isArray(this._config[k])) throw new Error(`"${k}" muss eine Liste sein`);
    }
    this._config.days = Math.min(Math.max(Number(this._config.days) || 2, 1), 4);
    this._built = false;
    this._sig = {};
    this._camToken = null;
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

  connectedCallback() { if (this._hass && this._config) this._start(); }

  disconnectedCallback() {
    this._timers.forEach(clearInterval); this._timers = [];
    clearTimeout(this._armTimer);
    if (this._unsubForecast) { this._unsubForecast.then((u) => u && u()).catch(() => {}); this._unsubForecast = null; }
    this._started = false;
  }

  _start() {
    if (this._started) return;
    this._started = true;
    this._timers.push(setInterval(() => this._renderHeader(true), 10000));
    this._timers.push(setInterval(() => this._loadCalendars(), 5 * 60000));
    this._timers.push(setInterval(() => this._loadTodo(), 2 * 60000));
    this._loadCalendars(); this._loadTodo(); this._subscribeForecast();
  }

  // ---------- Daten ----------

  async _loadCalendars() {
    const c = this._config; const hass = this._hass;
    if (!hass || !c.calendars.length) { this._events = []; this._renderCalendar(); return; }
    const from = startOfDay(new Date()); const to = addDays(from, c.days);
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
    this._renderCalendar();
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

  _subscribeForecast() {
    const c = this._config; const hass = this._hass;
    if (!c.weather || !hass.connection || !hass.states[c.weather]) return;
    try {
      this._unsubForecast = hass.connection.subscribeMessage(
        (msg) => { this._forecast = msg.forecast || []; this._renderCalendar(); },
        { type: 'weather/subscribe_forecast', forecast_type: 'daily', entity_id: c.weather },
      );
      this._unsubForecast.catch(() => {});
    } catch (err) { /* ältere HA-Version: ohne Vorschau */ }
  }

  // ---------- Aufbau ----------

  _build() {
    const c = this._config;
    this.style.height = c.height;
    const right = [
      c.waste.length ? '<section id="waste"></section>' : '',
      c.shopping ? '<section id="shopping"></section>' : '',
      c.events.length ? '<section id="events" class="grow"></section>' : '',
      c.travel.length || c.traffic_path ? '<section id="travel"></section>' : '',
    ].join('');
    const doorRow = c.door_button || c.night_button ? '<div class="two" id="door"></div>' : '';
    const left = [
      c.camera ? `<section class="grow" style="padding:12px">
        <div class="cam"><div class="live"><i></i>Live</div><span id="camhint">${esc(c.camera_name)}</span><img id="cam" alt="Kamera ${esc(c.camera_name)}" hidden></div>
        ${doorRow}</section>` : (doorRow ? `<section>${doorRow}</section>` : ''),
      c.covers.length ? '<section id="covers"></section>' : '',
      c.batteries.length ? '<section id="batteries"></section>' : '',
    ].join('');
    const cols = `${left ? '380px ' : ''}minmax(0,1fr)${right ? ' 320px' : ''}`;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
<div class="root">
  <header id="header"></header>
  <div class="grid" style="grid-template-columns:${cols}">
    ${left ? `<div class="col">${left}</div>` : ''}
    <section id="calendar"></section>
    ${right ? `<div class="col">${right}</div>` : ''}
  </div>
</div>`;
    const img = this.shadowRoot.getElementById('cam');
    if (img) {
      img.addEventListener('load', () => { img.hidden = false; });
      img.addEventListener('error', () => { img.hidden = true; this._camToken = null; this._camRetryAt = Date.now() + 30000; });
    }
    this._built = true;
  }

  _update() {
    const hass = this._hass; const c = this._config;
    const dark = c.theme === 'dark' || (c.theme === 'auto' && hass.themes && hass.themes.darkMode);
    this.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (!this._built) { this._build(); this._renderCalendar(); this._renderShopping(); }
    this._renderHeader(); this._renderCamera(); this._renderDoor(); this._renderCovers();
    this._renderBatteries(); this._renderList('waste', 'Müllabfuhr'); this._renderEvents(); this._renderTravel();
    const todoState = c.shopping && hass.states[c.shopping] ? hass.states[c.shopping].state : '';
    if (this._started && todoState !== this._todoState) { this._todoState = todoState; this._loadTodo(); }
  }

  /** innerHTML nur setzen, wenn sich der Inhalt geändert hat. */
  _set(id, html) {
    if (this._sig[id] === html) return;
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    this._sig[id] = html; el.innerHTML = html;
  }

  _state(entity) { return this._hass.states[entity]; }

  _renderHeader() {
    if (!this._built) return;
    const c = this._config; const now = new Date();
    const date = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const w = c.weather && this._state(c.weather);
    const today = this._forecast[0];
    const range = today && today.templow != null ? ` · ${Math.round(today.templow)}° bis ${Math.round(today.temperature)}°` : '';
    const wx = w ? `<div class="wx"><b>${esc(Math.round(Number(w.attributes.temperature)))}°</b><div class="muted">${esc(CONDITIONS[w.state] || w.state)}${range}</div></div>` : '';
    const persons = c.persons.map((p) => {
      const s = this._state(p.entity); if (!s) return '';
      const name = p.name || s.attributes.friendly_name || p.entity;
      const where = s.state === 'home' ? 'Zuhause' : s.state === 'not_home' ? 'Unterwegs' : s.state;
      const pic = s.attributes.entity_picture;
      const av = pic ? `<div class="avatar" style="background-image:url('${esc(pic)}')"></div>`
        : `<div class="avatar" style="background:${esc(p.color || '#B8C2CC')}">${esc(p.key || name[0])}</div>`;
      return `<div class="person">${av}<div><div style="font-weight:600">${esc(name)}</div><div class="muted small">${esc(where)}</div></div></div>`;
    }).join('');
    this._set('header', `<div class="clock">${hhmm(now)}</div>
<div><div class="date">${esc(date)}</div><div class="muted">KW ${isoWeek(now)}</div></div>
${wx}<div class="spacer"></div><div class="persons">${persons}</div>`);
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
    const rows = this._config.covers.map((cv, i) => {
      const s = this._state(cv.entity);
      const name = cv.name || (s && s.attributes.friendly_name) || cv.entity;
      let txt = '<span class="hint">nicht gefunden</span>';
      if (s) {
        const pos = s.attributes.current_position;
        txt = esc(COVER_STATES[s.state] || s.state) + (s.state === 'open' && pos != null && pos < 100 ? ` · ${esc(pos)} %` : '');
      }
      return `<div class="row"><div style="flex:1"><div class="name">${esc(name)}</div><div class="muted">${txt}</div></div>
<button class="sq" data-action="cover" data-i="${i}" data-dir="open" aria-label="${esc(name)} öffnen">${ICON_UP}</button>
<button class="sq" data-action="cover" data-i="${i}" data-dir="close" aria-label="${esc(name)} schließen">${ICON_DOWN}</button></div>`;
    }).join('');
    this._set('covers', `<h2>Rollläden</h2>${rows}`);
  }

  _renderBatteries() {
    const rows = this._config.batteries.map((b) => {
      const s = this._state(b.entity); const v = s ? Number(s.state) : NaN;
      const ok = Number.isFinite(v);
      const color = !ok ? 'var(--line)' : v < 20 ? 'var(--bad)' : v < 50 ? 'var(--warn)' : 'var(--good)';
      const name = b.name || (s && s.attributes.friendly_name) || b.entity;
      return `<div class="row">${b.key ? `<div class="chip" style="background:${esc(b.color || '#B8C2CC')}">${esc(b.key)}</div>` : ''}
<div style="width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</div>
<div class="bar"><i style="width:${ok ? Math.max(0, Math.min(100, v)) : 0}%;background:${color}"></i></div>
<div class="pct">${ok ? `${Math.round(v)} %` : '–'}</div></div>`;
    }).join('');
    this._set('batteries', `<h2>Ladestände</h2>${rows}`);
  }

  _renderCalendar() {
    if (!this._built) return;
    const c = this._config; const now = new Date();
    const seen = new Set();
    const legend = c.calendars.filter((k) => k.name && !seen.has(k.key + k.name) && seen.add(k.key + k.name))
      .map((k) => `<div class="legend"><span class="chip" style="width:18px;height:18px;background:${esc(k.color || '#B8C2CC')}">${esc(k.key || '')}</span>${esc(k.name)}</div>`).join('');
    let days = '';
    for (let i = 0; i < c.days; i++) {
      const day = addDays(now, i);
      const title = i === 0 ? 'Heute' : i === 1 ? 'Morgen' : day.toLocaleDateString('de-DE', { weekday: 'long' });
      const sub = `${WEEKDAYS[day.getDay()]}, ${pad(day.getDate())}.${pad(day.getMonth() + 1)}.`;
      let body;
      if (this._events === null) body = '<div class="muted">Termine werden geladen …</div>';
      else {
        const list = eventsForDay(this._events, day);
        body = list.length ? list.map((e) => {
          const past = !e.allDay && e.end < now;
          const end = !e.allDay && +e.end !== +e.start && +startOfDay(e.end) === +startOfDay(e.start) ? `bis ${hhmm(e.end)}` : '';
          const info = [end, e.info].filter(Boolean).join(' · ');
          const time = e.allDay ? 'ganzt.' : e.start < startOfDay(day) ? '…' : hhmm(e.start);
          return `<div class="ev${past ? ' past' : ''}"><div class="t">${time}</div><div class="chip" style="background:${esc(e.color)}">${esc(e.key)}</div>
<div class="x"><div style="font-weight:600">${esc(e.title)}</div>${info ? `<div class="muted small">${esc(info)}</div>` : ''}</div></div>`;
        }).join('') : `<div class="muted">${c.calendars.length ? 'Keine Termine' : 'Keine Kalender eingetragen'}</div>`;
      }
      days += `<div class="day"><div class="dayhead${i === 0 ? ' today' : ''}"><b>${esc(title)}</b><span class="muted">${sub}</span></div>${body}</div>`;
    }
    const fc = this._forecast.slice(1, 6).map((f) => {
      const d = new Date(f.datetime);
      const low = f.templow != null ? `${Math.round(f.templow)}° · ` : '';
      return `<div><span class="muted small">${WEEKDAYS[d.getDay()]}</span><b>${Math.round(f.temperature)}°</b><span class="muted small">${low}${esc(CONDITIONS[f.condition] || f.condition || '')}</span></div>`;
    }).join('');
    const failed = this._calFailed && this._calFailed.length
      ? `<div class="hint small">Nicht geladen: ${esc(this._calFailed.join(', '))}</div>` : '';
    this._set('calendar', `<div class="row" style="gap:14px;flex-wrap:wrap"><h2 style="flex:1">${esc(c.calendar_title)}</h2>${legend}</div>
<div class="days" style="grid-template-columns:repeat(${c.days},minmax(0,1fr))">${days}</div>${failed}${fc ? `<div class="fc">${fc}</div>` : ''}`);
  }

  _renderShopping() {
    if (!this._built) return;
    const c = this._config; if (!c.shopping) return;
    const items = this._todo;
    let body;
    if (items === null) body = `<div class="muted">${this._hass && this._state(c.shopping) ? 'Liste wird geladen …' : 'Liste nicht gefunden'}</div>`;
    else if (!items.length) body = '<div class="muted">Nichts zu besorgen</div>';
    else {
      const rest = items.length - c.shopping_max;
      body = items.slice(0, c.shopping_max).map((t) => `<div>${esc(t)}</div>`).join('') + (rest > 0 ? `<div class="muted">und ${rest} weitere</div>` : '');
    }
    const count = items && items.length ? `<div class="count">${items.length}</div>` : '';
    this._set('shopping', `<div class="row"><h2 style="flex:1">Bitte einkaufen</h2>${count}</div>${body}
${c.shopping_path ? '<a class="more" role="link" tabindex="0" data-action="nav" data-path="shopping_path">Ganze Liste öffnen</a>' : ''}`);
  }

  _renderList(id, title) {
    const list = this._config[id]; if (!list.length) return;
    const rows = list.map((it) => {
      const s = this._state(it.entity);
      const name = it.name || (s && s.attributes.friendly_name) || it.entity;
      const unit = s && s.attributes.unit_of_measurement ? ` ${s.attributes.unit_of_measurement}` : '';
      return `<div class="between"><span>${esc(name)}</span><span style="font-weight:600">${s ? esc(s.state + unit) : '<span class="hint">nicht gefunden</span>'}</span></div>`;
    }).join('');
    this._set(id, `<h2>${title}</h2>${rows}`);
  }

  _renderEvents() {
    const list = this._config.events; if (!list.length) return;
    const today = startOfDay(new Date());
    const rows = list.map((it) => {
      const s = this._state(it.entity);
      return { name: it.name || (s && s.attributes.friendly_name) || it.entity, at: s ? new Date(s.last_changed) : null };
    }).sort((a, b) => (b.at || 0) - (a.at || 0)).map((r) => {
      const t = !r.at ? '–' : r.at >= today ? hhmm(r.at) : `${pad(r.at.getDate())}.${pad(r.at.getMonth() + 1)}.`;
      return `<div class="row"><span class="tm">${t}</span><span>${esc(r.name)}</span></div>`;
    }).join('');
    this._set('events', `<h2>Rund ums Haus</h2>${rows}`);
  }

  _renderTravel() {
    const c = this._config; if (!c.travel.length && !c.traffic_path) return;
    this._renderList('travel', 'Verkehr');
    if (!c.travel.length) this._set('travel', '<h2>Verkehr</h2>');
    const el = this.shadowRoot.getElementById('travel');
    if (el && c.traffic_path && !el.querySelector('a.more')) {
      el.insertAdjacentHTML('beforeend', '<a class="more" role="link" tabindex="0" data-action="nav" data-path="traffic_path">Lagebild öffnen</a>');
    }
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
    } else if (a === 'nav') {
      const path = c[el.dataset.path];
      if (path) { history.pushState(null, '', path); window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true })); }
    }
  }
}

if (!customElements.get('ha-start2-card')) customElements.define('ha-start2-card', HaStart2Card);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'ha-start2-card')) {
  window.customCards.push({ type: 'ha-start2-card', name: 'Start 2 Card', description: 'Startseite fürs Wandpanel: Haustür, Rollläden, Kalender, Einkauf.' });
}
console.info(`%c ha-start2-card %c ${VERSION} `, 'background:#F2B544;color:#0F1418;font-weight:700', 'background:#16202A;color:#fff');

export { HaStart2Card, parseEvent, eventsForDay, isoWeek, VERSION };
