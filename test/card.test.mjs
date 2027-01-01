import { test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

let mod;
before(async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://ha.local/' });
  for (const k of ['window', 'document', 'HTMLElement', 'customElements', 'CustomEvent', 'history', 'localStorage']) globalThis[k] = dom.window[k];
  mod = await import('../dist/ha-start2-card.js');
});
// Karten nach jedem Test abhängen, damit keine Zeitgeber weiterlaufen (auch wenn ein Test fehlschlägt).
afterEach(() => {
  document.querySelectorAll('ha-start2-card').forEach((e) => e.remove());
});

const CONFIG = {
  waste_calendar: 'calendar.waste',
  waste_reminder: false, // sonst übernimmt nachmittags die Müll-Erinnerung die Kopfkarte
  route: {
    variants: [
      { name: 'Büro', stops: [{ name: 'Start' }, { name: 'Schule', info: 'Kind', travel: 'sensor.leg_school', usual: 10, arrive_by: '23:59' }, { name: 'Büro', travel: 12, usual: 14 }] },
      { name: 'Home-Office', stops: [{ name: 'Start' }, { name: 'Bäcker', travel: 'sensor.leg_missing' }] },
    ],
  },
  map_url: 'https://map.example/embed',
  school: { name: 'Kind', lessons: 'calendar.lessons', dates: 'calendar.school_dates' },
  kita: { name: 'Klein', calendar: 'calendar.kita' },
  family: [{ entity: 'calendar.family', name: 'Familie' }, { entity: 'calendar.missing', name: 'Weg' }],
  batteries: [{ entity: 'sensor.phone_a', name: 'Handy A' }, { entity: 'sensor.phone_b', name: 'Handy B' }],
};

const st = (state, attributes = {}) => ({ state, attributes, last_changed: new Date().toISOString() });
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (n) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); };
const at = (n, h, m = 0) => `${iso(day(n))}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;

function fakeHass(calls) {
  const CAL = {
    'calendar.waste': [{ summary: 'Gelbe Tonne', start: { date: iso(day(1)) }, end: { date: iso(day(2)) } }, { summary: 'Restmüll', start: { date: iso(day(5)) }, end: { date: iso(day(6)) } }],
    'calendar.lessons': [
      { summary: 'Mathe', description: 'Heft mit', start: { dateTime: at(0, 0, 1) }, end: { dateTime: at(0, 0, 30) } },
      { summary: 'Deutsch <b>', start: { dateTime: at(0, 23, 0) }, end: { dateTime: at(0, 23, 45) } },
      { summary: 'Sport', start: { dateTime: at(1, 8) }, end: { dateTime: at(1, 11, 30) } },
    ],
    'calendar.school_dates': [{ summary: 'Wandertag', start: { date: iso(day(3)) }, end: { date: iso(day(4)) } }],
    'calendar.kita': [{ summary: 'Laternenfest', start: { dateTime: at(2, 17) }, end: { dateTime: at(2, 18) } }],
    'calendar.family': [{ summary: 'Oma kommt', start: { dateTime: at(0, 23, 30) }, end: { dateTime: at(0, 23, 50) } }, { summary: 'Ausflug', start: { date: iso(day(1)) }, end: { date: iso(day(2)) } }],
  };
  return {
    themes: { darkMode: false },
    states: {
      'weather.forecast_home': st('rainy', { temperature: 6.4, apparent_temperature: 4 }),
      'sensor.leg_school': st('14'), 'sensor.phone_a': st('82'), 'sensor.phone_b': st('12'),
      ...Object.fromEntries(Object.keys(CAL).map((k) => [k, st('off')])),
    },
    callApi: async (method, path) => { calls.push(path); return CAL[path.split('?')[0].replace('calendars/', '')] || []; },
    connection: {
      subscribeMessage: (cb, msg) => {
        calls.push(msg.type);
        const h = (i, mm, p) => ({ datetime: new Date(Date.now() + i * 3600000).toISOString(), temperature: 6 + i * 0.3, precipitation: mm, precipitation_probability: p, condition: mm ? 'rainy' : 'cloudy' });
        cb({ forecast: Array.from({ length: 14 }, (_, i) => h(i, i < 2 ? 0.8 : 0, i < 2 ? 80 : 10)) });
        return Promise.resolve(() => {});
      },
    },
  };
}

async function mount(config = CONFIG) {
  const el = document.createElement('ha-start2-card');
  el.setConfig(config);
  document.body.appendChild(el);
  const calls = [];
  el.hass = fakeHass(calls);
  await new Promise((r) => setTimeout(r, 20));
  return { el, calls, root: el.shadowRoot, text: (id) => el.shadowRoot.getElementById(id).textContent.replace(/\s+/g, ' ') };
}

test('baut alle Bereiche in der Reihenfolge des Entwurfs', async () => {
  const { root, el } = await mount();
  const ids = [...root.querySelectorAll('section.card')].map((s) => s.id);
  assert.deepEqual(ids, ['top', 'route', 'weather', 'family', 'school', 'countdown', 'batteries', 'shopping', 'week']);
  el.remove();
});

test('Kopfkarte: Losfahren, Müll und Schulschluss', async () => {
  const { text, el } = await mount();
  assert.match(text('top'), /Losfahren um \d\d:\d\d/);
  assert.match(text('top'), /Schule bis 23:59/);
  assert.match(text('top'), /Verkehr \+4 Min\./);
  assert.match(text('top'), /heute rausstellen/);
  assert.match(text('top'), /Gelbe Tonne/);
  assert.match(text('top'), /Schulschluss Kind 23:45/);
  el.remove();
});

test('Pendeln: Kachel je Ziel mit Abweichung, Karte und Varianten', async () => {
  const { root, text, el } = await mount();
  const legs = root.querySelectorAll('#route .leg');
  assert.equal(legs.length, 2);
  assert.match(legs[0].textContent, /Schule\s*Kind/);
  assert.match(legs[0].textContent, /\+4 min/);
  assert.match(legs[1].textContent, /−2 min/);
  assert.equal(root.querySelector('#route iframe').getAttribute('src'), 'https://map.example/embed');
  assert.match(text('route'), /Strecke teils zäh/);
  root.querySelector('[data-action="variant"][data-i="1"]').click();
  assert.match(text('route'), /keine Daten/);
  assert.match(text('top'), /Fahrzeit fehlt/);
  root.querySelector('[data-action="variant"][data-i="0"]').click();
  el.remove();
});

test('Wetter: Temperatur, Aussage, Schirm und Stundenverlauf', async () => {
  const { root, text, el } = await mount();
  assert.match(text('weather'), /6,4°/);
  assert.match(text('weather'), /gefühlt 4° · Regen/);
  assert.match(text('weather'), /Schirm, Jacke, Matschhose/);
  assert.match(text('weather'), /Regen bis ca\. \d\d:\d\d, danach trocken/);
  assert.ok(root.querySelector('#weather svg.ch'));
  assert.match(text('weather'), /Jetzt/);
  el.remove();
});

test('Schule: Stundenplan, heute, morgen und Termine in einem Block', async () => {
  const { root, text, el } = await mount();
  assert.match(text('school'), /Heute 00:01 – 23:45/);
  assert.match(text('school'), /Heft mit/);
  assert.equal(root.querySelectorAll('#school .lesson').length, 2);
  assert.ok(root.getElementById('school').innerHTML.includes('Deutsch &lt;b&gt;'));
  assert.match(text('school'), /Wandertag/);
  assert.match(text('school'), /in 3 Tagen/);
  assert.match(text('school'), /Schule 08:00 – 11:30\s*morgen/);
  el.remove();
});

test('KiTa-Termine im Schulblock, Familie und Ladestand', async () => {
  const { text, el } = await mount();
  assert.match(text('school'), /Schule · Kind und KiTa · Klein/);
  assert.match(text('school'), /Laternenfest\s*KiTa Klein · 17:00–18:00/);
  assert.match(text('school'), /Als Nächstes · Schule und KiTa/);
  assert.match(text('family'), /Oma kommt/);
  assert.match(text('family'), /ganzt\.\s*Ausflug/);
  assert.match(text('family'), /Weg fehlt/);
  assert.match(text('batteries'), /Handy B laden/);
  assert.doesNotMatch(text('batteries'), /Handy A/);
  el.remove();
});

test('Woche: sieben Tage, heute markiert, Schulzeiten', async () => {
  const { root, el } = await mount();
  const days = root.querySelectorAll('#week .day');
  assert.equal(days.length, 7);
  const today = root.querySelector('#week .day.today');
  assert.match(today.textContent, /heute/);
  assert.match(today.textContent, /Schule 00:01–23:45/);
  el.remove();
});

test('ohne Angaben: verständliche Hinweise statt Fehler', async () => {
  const { text, root, el } = await mount({});
  assert.match(text('route'), /Keine Pendelroute eingetragen/);
    assert.match(text('school'), /Keine Schule und keine KiTa eingetragen/);
  assert.equal(root.querySelector('.brow').style.display, 'none');
  assert.match(text('top'), /Guten (Morgen|Tag|Abend)/);
  el.remove();
});

test('fehlender Kalender wird gemeldet', async () => {
  const { text, el } = await mount({ school: { lessons: 'calendar.nope' } });
  assert.match(text('school'), /Stundenplan-Kalender nicht gefunden/);
  el.remove();
});

test('setConfig prüft die Angaben', () => {
  const el = document.createElement('ha-start2-card');
  assert.throws(() => el.setConfig({ batteries: 'x' }), /Liste/);
  assert.throws(() => el.setConfig({ route: { variants: [] } }), /route\.variants/);
  assert.throws(() => el.setConfig({ route: { variants: [{ stops: [{ name: 'A' }] }] } }), /zwei Halte/);
});

test('computeRoute rechnet Abfahrt rückwärts vom Termin', () => {
  const now = new Date(2026, 11, 17, 7, 0);
  const r = mod.computeRoute([{ name: 'A' }, { name: 'B', minutes: 15, usual: 12, arrive_by: '07:50', stay: 2 }, { name: 'C', minutes: 7, usual: 7 }], now, 5);
  assert.equal(r.depart.getHours() * 60 + r.depart.getMinutes(), 7 * 60 + 30);
  assert.equal(r.delay, 3);
  assert.equal(r.stops[1].eta.getMinutes(), 45);
  assert.equal(r.stops[2].eta.getMinutes(), 54);
  const late = mod.computeRoute([{ name: 'A' }, { name: 'B', minutes: 15, arrive_by: '07:50' }], new Date(2026, 11, 17, 7, 40), 5);
  assert.equal(late.late, true);
});

test('Hilfsfunktionen', () => {
  assert.equal(mod.untilWord(0), 'heute');
  assert.equal(mod.untilWord(1), 'morgen');
  assert.equal(mod.untilWord(4), 'in 4 Tagen');
  assert.equal(mod.untilWord(28), 'in 4 Wochen');
  assert.equal(mod.legState(null), 'none');
  assert.equal(mod.legState(1), 'good');
  assert.equal(mod.legState(4), 'warn');
  assert.equal(mod.legState(12), 'bad');
  assert.equal(mod.batteryState(15), 'bad');
  assert.equal(mod.batteryState(45), 'warn');
  assert.equal(mod.batteryState(80), 'good');
  const now = new Date(2026, 11, 17, 7, 0);
  const hourly = [9, 10, 11, 12, 13, 14, 15, 16].map((h) => ({ datetime: new Date(2026, 11, 17, h).toISOString(), precipitation: h >= 15 ? 0.6 : 0, condition: h >= 15 ? 'rainy' : 'cloudy' }));
  assert.equal(mod.weatherHeadline(now, hourly, 'cloudy'), 'Regen ab ca. 15 Uhr, bis dahin trocken');
  assert.equal(mod.needUmbrella(now, hourly), false, 'leichter Regen (0,6 mm) reicht nicht');
  const heavy = hourly.map((h, i) => ({ ...h, precipitation: i === 6 ? 1.4 : h.precipitation }));
  assert.equal(mod.needUmbrella(now, heavy), true, 'deutlicher Regen (1,4 mm)');
  assert.equal(mod.needUmbrella(now, hourly, 0.5), true, 'Schwelle rain_min_mm einstellbar');
  assert.equal(mod.wasteDays('morgen', {}, now), 1);
});

test('nur KiTa eingetragen: Termine über die ganze Breite', async () => {
  const { text, el } = await mount({ kita: { name: 'Klein', calendar: 'calendar.kita' } });
  assert.match(text('school'), /KiTa · Klein/);
  assert.match(text('school'), /Laternenfest/);
  el.remove();
});

test('Müll: am Nachmittag vor der Abholung groß in der Kopfkarte', async () => {
  const { text, el } = await mount({ waste_calendar: 'calendar.waste', waste_reminder: '00:00' });
  assert.match(text('top'), /Gelbe Tonne rausstellen/);
  assert.match(text('top'), /Abholung morgen früh/);
  el.remove();
  const off = await mount({ waste_calendar: 'calendar.waste', waste_reminder: false });
  assert.doesNotMatch(off.text('top'), /Gelbe Tonne rausstellen/);
  off.el.remove();
});

test('Einkauf: Liste aus der To-do-Entität', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({});
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.states['todo.einkaufsliste'] = st('2', { friendly_name: 'Einkaufsliste' });
  hass.callWS = async (msg) => (msg.type === 'todo/item/list' ? { items: [{ summary: 'Milch', status: 'needs_action' }, { summary: 'Brot', status: 'needs_action' }, { summary: 'Salz', status: 'completed' }] } : {});
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  const t = el.shadowRoot.getElementById('shopping').textContent.replace(/\s+/g, ' ');
  assert.match(t, /2 Sachen/);
  assert.match(t, /Milch, Brot/);
  assert.doesNotMatch(t, /Salz/);
  el.remove();
});

test('Regen: Hinweis auf Schirm oder Jacke auch in der Kopfkarte', async () => {
  const { text, el } = await mount();
  assert.match(text('top'), /Matschhose/);
  const now = new Date(2026, 11, 17, 7, 0);
  const likely = [9, 10].map((h) => ({ datetime: new Date(2026, 11, 17, h).toISOString(), precipitation: 0, precipitation_probability: h === 10 ? 70 : 10, condition: 'cloudy' }));
  assert.equal(mod.needUmbrella(now, likely), false, 'nur wahrscheinlich, aber kein Regen in mm');
  const sure = likely.map((h) => ({ ...h, precipitation: 0.6, precipitation_probability: 85 }));
  assert.equal(mod.needUmbrella(now, sure), true, 'sehr sicherer Regen');
  el.remove();
});

test('NINA: schwere Warnung übernimmt die Kopfkarte, leichte als Chip', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({});
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.states['binary_sensor.musterstadt_warning_1'] = st('on', { headline: 'Unwetterwarnung Sturm', severity: 'Severe', sender: 'DWD', expires: new Date(Date.now() + 3600000).toISOString() });
  hass.states['binary_sensor.musterstadt_warning_2'] = st('on', {});
  hass.states['binary_sensor.musterstadt_warning_3'] = st('off', {});
  hass.states['sensor.musterstadt_warning_2_headline'] = st('Glätte');
  hass.states['sensor.musterstadt_warning_2_severity'] = st('Minor');
  hass.entities = {
    'binary_sensor.musterstadt_warning_2': { platform: 'nina', device_id: 'd2' },
    'sensor.musterstadt_warning_2_headline': { platform: 'nina', device_id: 'd2', translation_key: 'headline' },
    'sensor.musterstadt_warning_2_severity': { platform: 'nina', device_id: 'd2', translation_key: 'severity' },
  };
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  const t = el.shadowRoot.getElementById('top').textContent.replace(/\s+/g, ' ');
  assert.match(t, /Unwetterwarnung Sturm/);
  assert.match(t, /DWD/);
  assert.match(t, /Glätte/);
  // Tipp auf eine Warnung öffnet das Warnfenster von ha-news-card mit genau dieser Warnung.
  const got = [];
  const hear = (ev) => got.push(ev.detail.entity_id);
  window.addEventListener('ha-nina-warnung', hear);
  el.shadowRoot.querySelector('.warnttl').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  el.shadowRoot.querySelector('.chip[data-action="nina"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  window.removeEventListener('ha-nina-warnung', hear);
  assert.deepEqual(got, ['binary_sensor.musterstadt_warning_1', 'binary_sensor.musterstadt_warning_2']);
  el.remove();
});

// So legt Home Assistant ab 2026.11 die Sensoren an: alle Warnungen einer Region hängen am selben Gerät.
for (const [lang, warn, headline, severity] of [['englisch', 'warning', 'headline', 'severity'], ['deutsch', 'warnung', 'uberschrift', 'schwere']]) {
  test(`NINA: mehrere Warnungen am selben Gerät behalten je ihren Text und ihre Schwere (${lang})`, async () => {
    const el = document.createElement('ha-start2-card');
    el.setConfig({});
    document.body.appendChild(el);
    const hass = fakeHass([]);
    hass.entities = {};
    const add = (id, state, key) => { hass.states[id] = st(state); hass.entities[id] = { platform: 'nina', device_id: 'region', translation_key: key }; };
    [['Glätte', 'minor'], ['Orkanböen', 'extreme'], ['Starkregen', 'moderate']].forEach(([h, s], i) => {
      add(`binary_sensor.musterstadt_${warn}_${i + 1}`, 'on', 'warning');
      add(`sensor.musterstadt_${headline}_${i + 1}`, h, 'headline');
      add(`sensor.musterstadt_${severity}_${i + 1}`, s, 'severity');
    });
    el.hass = hass;
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(el._warnings().map((w) => [w.headline, w.level]), [['Orkanböen', 4], ['Starkregen', 2], ['Glätte', 1]]);
    assert.match(el.shadowRoot.querySelector('#top .ttl').textContent, /Orkanböen/);
    // Fehlt der Text zu einer Warnung, darf nicht der einer anderen einspringen.
    hass.states[`sensor.musterstadt_${headline}_2`] = st('unavailable');
    assert.ok(!['Glätte', 'Starkregen'].includes(el._warnings()[0].headline));
    el.remove();
  });
}

test('Akkus: ausgeblendet, solange alle genug Ladung haben', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({ batteries: [{ entity: 'sensor.phone_a', name: 'Handy A' }] });
  document.body.appendChild(el);
  el.hass = fakeHass([]);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(el.shadowRoot.getElementById('batteries').style.display, 'none');
  el.remove();
});

test('Einkauf: leere Liste wird ausgeblendet', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({});
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.states['todo.einkauf'] = st('0', { friendly_name: 'Einkauf' });
  hass.callWS = async () => ({ items: [] });
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(el.shadowRoot.getElementById('shopping').style.display, 'none');
  el.remove();
});

test('KiTa: fester Tagesablauf bleibt draußen, besondere Termine bleiben', () => {
  const ev = (title, n, h, extra = {}) => mod.parseEvent({ summary: title, start: { dateTime: at(n, h) }, end: { dateTime: at(n, h + 1) }, ...extra });
  const list = [
    ev('Freispiel', 0, 9), ev('Freispiel', 1, 9), ev('Freispiel', 2, 9),
    ev('Turnen', 1, 10, { rrule: 'FREQ=WEEKLY' }),
    ev('offenes Frühstück', 1, 8),
    ev('Laternenfest', 2, 17),
    mod.parseEvent({ summary: 'Schließtag', start: { date: iso(day(4)) }, end: { date: iso(day(5)) } }),
  ];
  const left = mod.dropRoutine(list, ['frühstück']).map((e) => e.title);
  assert.deepEqual(left, ['Laternenfest', 'Schließtag']);
  assert.equal(mod.dropRoutine(list, [], false).length, list.length);
});

test('Akkus: Geräte ohne Wert bleiben aus', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({ batteries: [{ entity: 'sensor.phone_a', name: 'Handy A' }, { entity: 'sensor.phone_x', name: 'Uhr' }] });
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.states['sensor.phone_x'] = st('unavailable');
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(el.shadowRoot.getElementById('batteries').style.display, 'none');
});

test('Schule: an einem freien Tag steht der nächste Schultag da', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({ school: { name: 'Kind', lessons: 'calendar.lessons' } });
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.callApi = async () => [
    { summary: 'Mathe', start: { dateTime: at(2, 8) }, end: { dateTime: at(2, 9) } },
    { summary: 'Kunst', start: { dateTime: at(2, 9) }, end: { dateTime: at(2, 10, 30) } },
  ];
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  const t = el.shadowRoot.getElementById('school').textContent.replace(/\s+/g, ' ');
  assert.match(t, /Heute frei/);
  assert.match(t, new RegExp(`${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][day(2).getDay()]} \\d\\d\\.\\d\\d\\. 08:00 – 10:30`));
  assert.match(t, /Mathe/);
  assert.match(t, /Kunst/);
});

test('freier Tag: Kopfkarte ohne Losfahren, Pendeln als Fahrzeiten jetzt', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({ ...CONFIG, waste_calendar: '' });
  document.body.appendChild(el);
  const hass = fakeHass([]);
  const base = hass.callApi;
  hass.callApi = async (m, path) => (path.startsWith('calendars/calendar.lessons')
    ? [{ summary: 'Mathe', start: { dateTime: at(2, 8) }, end: { dateTime: at(2, 9) } }]
    : base(m, path));
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  const top = el.shadowRoot.getElementById('top').textContent.replace(/\s+/g, ' ');
  const route = el.shadowRoot.getElementById('route').textContent.replace(/\s+/g, ' ');
  assert.match(top, /Guten (Morgen|Tag|Abend)/);
  assert.match(top, /Heute frei/);
  assert.match(top, /Schule wieder \S+ 08:00/);
  assert.doesNotMatch(top, /Losfahren|Fahrzeit fehlt/);
  assert.match(route, /Fahrzeiten jetzt · gesamt \d+ min · nächster Schultag/);
  assert.doesNotMatch(route, /bis 23:59/);
});

test('Verkehrskarte: Antippen springt zur Ansicht mit der ha-traffic-card', async () => {
  history.replaceState(null, '', '/dashboard-wand/start');
  const el = document.createElement('ha-start2-card');
  el.setConfig(CONFIG);
  document.body.appendChild(el);
  const hass = fakeHass([]);
  let asked;
  hass.callWS = async (msg) => {
    if (msg.type === 'lovelace/config') { asked = msg.url_path; return { views: [{ path: 'start', cards: [{ type: 'custom:ha-start2-card' }] }, { path: 'verkehr', sections: [{ cards: [{ type: 'custom:traffic-card' }] }] }] }; }
    return { items: [] };
  };
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  let fired = false;
  window.addEventListener('location-changed', () => { fired = true; }, { once: true });
  el.shadowRoot.querySelector('.map').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(asked, 'dashboard-wand');
  assert.equal(window.location.pathname, '/dashboard-wand/verkehr');
  assert.ok(fired);
});

test('Pendeln: Gesamtdauer und Ankunft in der Überschrift', async () => {
  const { text } = await mount();
  // Schule 14 min + Büro 12 min = 26 min
  assert.match(text('route'), /gesamt 26 min · an Büro \d\d:\d\d/);
});

test('Sprünge: Wetter zur Wetterkarte, Diese Woche zur Kalender-Wochenansicht', async () => {
  history.replaceState(null, '', '/dashboard-wand/start');
  const el = document.createElement('ha-start2-card');
  el.setConfig(CONFIG);
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.callWS = async (msg) => {
    if (msg.type === 'lovelace/config') return { views: [{ path: 'start', cards: [{ type: 'custom:ha-start2-card' }] }, { path: 'wetter', cards: [{ type: 'custom:ha-weather-card' }] }, { path: 'kalender', cards: [{ type: 'custom:ha-cal-card' }] }] };
    return { items: [] };
  };
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  el.shadowRoot.getElementById('weather').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(window.location.pathname, '/dashboard-wand/wetter');
  el.shadowRoot.getElementById('week').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(window.location.pathname + window.location.search, '/dashboard-wand/kalender?view=week');
});

test('abends vor einem freien Tag: kein „Morgen losfahren“, sondern „Morgen frei“', async () => {
  const el = document.createElement('ha-start2-card');
  const route = { variants: [{ name: 'Büro', stops: [{ name: 'Start' }, { name: 'Schule', travel: 'sensor.leg_school', usual: 10, arrive_by: '00:00' }, { name: 'Büro', travel: 12 }] }] };
  el.setConfig({ ...CONFIG, waste_calendar: '', route });
  document.body.appendChild(el);
  const hass = fakeHass([]);
  const base = hass.callApi;
  // heute Schule (schon vorbei), morgen keine, übermorgen wieder
  hass.callApi = async (m, path) => (path.startsWith('calendars/calendar.lessons')
    ? [{ summary: 'Mathe', start: { dateTime: at(0, 0, 1) }, end: { dateTime: at(0, 0, 2) } }, { summary: 'Mathe', start: { dateTime: at(2, 8) }, end: { dateTime: at(2, 9) } }]
    : base(m, path));
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 20));
  const top = el.shadowRoot.getElementById('top').textContent.replace(/\s+/g, ' ');
  const routeText = el.shadowRoot.getElementById('route').textContent.replace(/\s+/g, ' ');
  assert.match(top, /Morgen frei/);
  assert.match(top, /Schule wieder \S+ 08:00/);
  assert.doesNotMatch(top, /losfahren|Schulschluss/i);
  assert.match(routeText, /Fahrzeiten jetzt/);
});

test('Pendeln: Sensor ohne Wert nimmt letzten Wert aus dem Verlauf, sonst die übliche Zeit', async () => {
  const el = document.createElement('ha-start2-card');
  const route = { variants: [{ name: 'Büro', stops: [{ name: 'Start' }, { name: 'Schule', travel: 'sensor.leg_off', usual: 10 }, { name: 'Büro', travel: 'sensor.leg_off2', usual: 14 }] }] };
  el.setConfig({ ...CONFIG, route });
  document.body.appendChild(el);
  const hass = fakeHass([]);
  hass.states['sensor.leg_off'] = { state: 'unavailable', attributes: {} };
  hass.states['sensor.leg_off2'] = { state: 'unavailable', attributes: {} };
  const base = hass.callApi;
  hass.callApi = async (m, path) => (path.startsWith('history/period')
    ? (path.includes('leg_off2') ? [[]] : [[{ state: '11', last_changed: new Date(Date.now() - 3600000).toISOString() }, { state: 'unavailable' }]])
    : base(m, path));
  el.hass = hass;
  await new Promise((r) => setTimeout(r, 30));
  const route2 = el.shadowRoot.getElementById('route').textContent.replace(/\s+/g, ' ');
  assert.match(route2, /Schule.*Stand \d\d:\d\d.*11 ?min/);
  assert.match(route2, /Büro.*geschätzt.*14 ?min/);
  assert.doesNotMatch(route2, /keine Daten/);
});

test('Müll: Tipp öffnet Fenster mit allen Abholungen und Symbolen, Tipp daneben schließt', async () => {
  const { root } = await mount({ ...CONFIG, waste_reminder: false });
  root.querySelector('[data-action="waste"]').click();
  const ov = root.getElementById('ov');
  assert.equal(ov.hidden, false);
  const rows = [...ov.querySelectorAll('.wrow')];
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /Gelbe Tonne.*morgen/);
  assert.match(rows[1].textContent, /Restmüll.*in 5 Tagen/);
  assert.ok(rows.every((r) => r.querySelector('.wi svg')));
  assert.match(rows[0].querySelector('.wi').getAttribute('style'), /background:#B8860B/i);
  ov.click();
  assert.equal(ov.hidden, true);
});

test('Müll: „Steht draußen“ schreibt das Abholdatum, die Erinnerung verschwindet und lässt sich zurücknehmen', async () => {
  const { el, root, text } = await mount({ waste_calendar: 'calendar.waste', waste_reminder: '00:00', waste_done: 'input_datetime.out' });
  assert.equal(root.querySelector('#top [data-action="out"]'), null, 'ohne Helfer kein Knopf');
  const calls = [];
  const set = (v) => { el.hass = { ...el._hass, callService: async (...a) => { calls.push(a); }, states: { ...el._hass.states, 'input_datetime.out': st(v) } }; };
  set(iso(day(0)));
  assert.match(text('top'), /Gelbe Tonne rausstellen/);
  root.querySelector('#top [data-action="out"]').click();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(calls[0], ['input_datetime', 'set_datetime', { entity_id: 'input_datetime.out', date: iso(day(1)) }]);
  set(iso(day(1)));
  assert.doesNotMatch(text('top'), /rausstellen/);
  assert.match(text('top'), /Müll · steht draußen/);
  root.querySelector('[data-action="waste"]').click();
  const b = root.querySelector('#ov [data-action="out"]');
  assert.match(b.textContent, /Doch nicht draußen/);
  b.click();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(calls[1][2].date, iso(day(-1)));
});

test('Müll: scheitert das Speichern, bleibt die Erinnerung mit Hinweis stehen', async () => {
  const { el, root, text } = await mount({ waste_calendar: 'calendar.waste', waste_reminder: '00:00', waste_done: 'input_datetime.out' });
  el.hass = { ...el._hass, callService: async () => { throw new Error('weg'); }, states: { ...el._hass.states, 'input_datetime.out': st('2020-01-01') } };
  root.querySelector('#top [data-action="out"]').click();
  await new Promise((r) => setTimeout(r, 5));
  assert.match(text('top'), /Gelbe Tonne rausstellen/);
  assert.match(text('top'), /noch einmal tippen/);
});

// ---------- Countdown ----------

const NOW_C = new Date(2027, 0, 7, 7, 12);
const allDayEv = (title, a, b) => ({ title, allDay: true, start: a, end: b });

test('Countdown: Datum einmalig oder jedes Jahr', () => {
  const { countDate } = mod;
  assert.equal(+countDate('2027-07-25', NOW_C), +new Date(2027, 6, 25));
  assert.equal(+countDate('25.07.2027', NOW_C), +new Date(2027, 6, 25));
  assert.equal(+countDate('19.01.', NOW_C), +new Date(2027, 0, 19));
  assert.equal(+countDate('01-07', NOW_C), +new Date(2027, 0, 7)); // heute zählt noch
  assert.equal(+countDate('06.01.', NOW_C), +new Date(2028, 0, 6));
  assert.equal(+countDate('29.02.', NOW_C), +new Date(2028, 1, 29));
  assert.equal(countDate('31.02.', NOW_C), null);
  assert.equal(countDate('bald', NOW_C), null);
});

test('Countdown: nur echte Anlässe, sortiert, ohne Doppelte, höchstens drei', () => {
  const d = (m, x, y = 2027) => new Date(y, m - 1, x);
  const list = mod.countdownList([
    allDayEv('Sommerferien', d(7, 19), d(9, 1)),
    allDayEv('Osterferien', d(3, 22), d(4, 4)), allDayEv('Osterferien NRW', d(3, 22), d(4, 4)),
    allDayEv('B, R: Geburtstag Mia', d(1, 19), d(1, 20)), allDayEv('B, R: Geburtstag Mia', d(1, 19, 2028), d(1, 20, 2028)),
    allDayEv('Ferienbetreuung anmelden', d(1, 8), d(1, 9)), allDayEv('Geschenk für Geburtstag', d(1, 9), d(1, 10)),
    allDayEv('Letzter Schultag vor den Ferien', d(3, 19), d(3, 20)), allDayEv('Weihnachtsferien', d(12, 23, 2026), d(1, 7)),
    allDayEv('Zahnarzt', d(1, 8), d(1, 9)),
  ], [{ name: 'Nordsee', date: '2027-05-01' }], NOW_C);
  assert.deepEqual(list.map((e) => [e.title, e.days]), [['Geburtstag Mia', 12], ['Osterferien', 74], ['Nordsee', 114]]);
});

test('Countdown: eigene Wörter, Kürzel bleibt bei bloßem „Geburtstag“, laufende Ferien zählen 0', () => {
  const d = (m, x, y = 2027) => new Date(y, m - 1, x);
  const list = mod.countdownList([
    allDayEv('E: Geburtstag', d(1, 10), d(1, 11)), allDayEv('Karneval', d(2, 4), d(2, 10)), allDayEv('Weihnachtsferien', d(12, 23, 2026), d(1, 9)),
  ], [], NOW_C, ['Karneval']);
  assert.deepEqual(list.map((e) => [e.title, e.days]), [['Weihnachtsferien', 0], ['E: Geburtstag', 3], ['Karneval', 28]]);
});

test('Countdown: ohne Anlass ausgeblendet, mit Anlass Kacheln; enger Platz kürzt die Schultermine', async () => {
  const none = await mount();
  assert.equal(none.root.getElementById('countdown').style.display, 'none');
  none.el.remove();
  const d = day(5); const dd = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
  const { el, root, text } = await mount({ ...CONFIG, countdown: { items: [{ name: 'Fest <b>', date: dd }, { name: 'Geburtstag Mia', date: iso(day(0)) }] } });
  assert.equal(root.getElementById('countdown').style.display, '');
  assert.match(text('countdown'), /Heute: Geburtstag Mia ?Alles Gute zum Geburtstag!/);
  assert.match(text('countdown'), /5 ?Fest <b> ?noch 5-mal schlafen/);
  assert.equal(root.querySelectorAll('#countdown .dots i').length, 5);
  // Handy B unter 20 %: untere Zeile sichtbar, also höchstens sechs Zeilen im Schulblock
  el._cal.dates = Array.from({ length: 12 }, (_, i) => ({ title: `Termin ${i}`, note: '', start: day(3 + i), end: day(4 + i), allDay: true }));
  el._renderAll();
  assert.equal(root.querySelectorAll('#school .date').length, 6);
  el._config.batteries = []; el._renderAll();
  assert.equal(root.querySelectorAll('#school .date').length, 8);
  el.remove();
});

test('Countdown: liest Familie und Schultermine ein Jahr voraus, false schaltet ab', async () => {
  const a = await mount();
  const far = (p) => (new Date(decodeURIComponent(p.split('end=')[1])) - Date.now()) / 86400000 > 360;
  assert.deepEqual(a.calls.filter((p) => p.startsWith('calendars/') && far(p)).map((p) => p.split('?')[0]).sort(), ['calendars/calendar.family', 'calendars/calendar.school_dates']);
  a.el.remove();
  const b = await mount({ ...CONFIG, countdown: false });
  assert.equal(b.calls.filter((p) => p.startsWith('calendars/') && far(p)).length, 0);
  b.el.remove();
});

test('Countdown: falsche Angaben werden gemeldet', () => {
  const el = document.createElement('ha-start2-card');
  assert.throws(() => el.setConfig({ countdown: { items: [{ name: 'X', date: 'bald' }] } }), /countdown\.items/);
  assert.throws(() => el.setConfig({ countdown: { words: 'x' } }), /countdown\.words/);
});
