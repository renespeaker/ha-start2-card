import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

let mod;
before(async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://ha.local/' });
  for (const k of ['window', 'document', 'HTMLElement', 'customElements', 'CustomEvent', 'history', 'localStorage']) globalThis[k] = dom.window[k];
  mod = await import('../dist/ha-start2-card.js');
});

const CONFIG = {
  persons: [{ entity: 'person.anna', key: 'A' }, { entity: 'person.ben', key: 'B' }],
  home_status: [{ entity: 'binary_sensor.window', name: 'Küchenfenster' }, { entity: 'binary_sensor.door', name: 'Haustür' }],
  camera: 'camera.front_door', door_button: 'button.door_open', night_button: 'button.door_light',
  covers: [{ entity: 'cover.ground_floor', name: 'Erdgeschoss' }, { entity: 'cover.missing', name: 'Terrasse' }],
  batteries: [{ entity: 'sensor.phone_a_battery', name: 'Handy A' }, { entity: 'sensor.phone_b_battery', name: 'Handy B' }],
  calendars: [{ entity: 'calendar.family', key: 'F', name: 'Familie', color: '#B8C2CC' }, { entity: 'calendar.missing', key: 'X' }],
  shopping: 'todo.shopping',
  waste_calendar: 'calendar.waste',
  waste: [{ entity: 'sensor.paper', name: 'Papier' }],
  route: {
    variants: [
      { name: 'Home-Office', stops: [{ name: 'Start' }, { name: 'Sporthalle', travel: 'sensor.leg_school', usual: 10, arrive_by: '07:50' }, { name: 'Bäcker', travel: 12 }] },
      { name: 'Büro', stops: [{ name: 'Start' }, { name: 'Büro', travel: 'sensor.leg_missing' }] },
    ],
  },
};

const st = (state, attributes = {}) => ({ state, attributes, last_changed: new Date().toISOString() });
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function fakeHass(calls) {
  const today = new Date(); const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return {
    themes: { darkMode: false },
    states: {
      'weather.forecast_home': st('cloudy', { temperature: 6.4, wind_speed: 14, humidity: 88 }),
      'person.anna': st('home', { friendly_name: 'Anna' }),
      'person.ben': st('not_home', { friendly_name: 'Ben' }),
      'binary_sensor.window': st('on'), 'binary_sensor.door': st('off'),
      'camera.front_door': st('idle', { access_token: 'tok' }),
      'cover.ground_floor': st('open', { current_position: 100 }),
      'sensor.phone_a_battery': st('82'), 'sensor.phone_b_battery': st('18'),
      'calendar.family': st('off'), 'todo.shopping': st('2'),
      'calendar.waste': st('off'), 'sensor.paper': st('in 8 Tagen'),
      'sensor.leg_school': st('14', { unit_of_measurement: 'min' }),
    },
    callApi: async (method, path) => {
      calls.push(['api', path]);
      if (path.startsWith('calendars/calendar.waste')) {
        const d5 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 5); const d6 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6);
        return [
          { summary: 'Restmüll', start: { date: iso(d5) }, end: { date: iso(d6) } },
          { summary: 'Gelbe Tonne', start: { date: iso(tomorrow) }, end: { date: iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2)) } },
        ];
      }
      return [
        { summary: 'Turnen <b>', start: { dateTime: `${iso(today)}T16:30:00` }, end: { dateTime: `${iso(today)}T17:30:00` } },
        { summary: 'Gelbe Tonne', start: { date: iso(today) }, end: { date: iso(tomorrow) } },
        { summary: 'Schwimmen', start: { dateTime: `${iso(tomorrow)}T08:00:00` }, end: { dateTime: `${iso(tomorrow)}T09:00:00` }, location: 'Bad' },
      ];
    },
    callWS: async (msg) => { calls.push(['ws', msg.type]); return { items: [{ summary: 'Milch', status: 'needs_action' }, { summary: 'Alt', status: 'completed' }] }; },
    callService: (domain, service, data) => calls.push(['service', domain, service, data.entity_id]),
    connection: {
      subscribeMessage: (cb, msg) => {
        const day = (n, t, lo) => ({ datetime: new Date(Date.now() + n * 864e5).toISOString(), temperature: t, templow: lo, condition: 'rainy' });
        cb({ forecast: msg.forecast_type === 'daily' ? [day(0, 7, 3), day(1, 5, 1), day(2, 4, -1)] : [{ datetime: new Date().toISOString(), temperature: 6, precipitation_probability: 70 }] });
        return Promise.resolve(() => {});
      },
    },
  };
}

test('isoWeek', () => {
  assert.equal(mod.isoWeek(new Date(2026, 11, 10)), 50);
  assert.equal(mod.isoWeek(new Date(2027, 0, 1)), 53);
});

test('eventsForDay: ganztägig zuerst, Ende exklusiv', () => {
  const cal = { key: 'F', color: '#fff' };
  const evs = [
    mod.parseEvent({ summary: 'B', start: { dateTime: '2026-12-10T16:30:00' }, end: { dateTime: '2026-12-10T17:00:00' } }, cal),
    mod.parseEvent({ summary: 'A', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } }, cal),
    mod.parseEvent({ summary: 'C', start: { date: '2026-12-09' }, end: { date: '2026-12-10' } }, cal),
  ];
  assert.deepEqual(mod.eventsForDay(evs, new Date(2026, 11, 10)).map((e) => e.title), ['A', 'B']);
  assert.deepEqual(mod.eventsForDay(evs, new Date(2026, 11, 11)).map((e) => e.title), []);
});

test('laneBlock: Lage im Tagesband, außerhalb abgeschnitten', () => {
  const day = new Date(2026, 11, 10);
  const ev = (a, b) => ({ start: new Date(2026, 11, 10, ...a), end: new Date(2026, 11, 10, ...b) });
  assert.deepEqual(mod.laneBlock(ev([8, 0], [12, 0]), day, 6, 22), { left: 0.125, width: 0.25 });
  assert.deepEqual(mod.laneBlock(ev([5, 0], [7, 0]), day, 6, 22), { left: 0, width: 0.0625 });
  assert.equal(mod.laneBlock(ev([4, 0], [5, 0]), day, 6, 22), null);
  assert.equal(mod.laneBlock(ev([22, 30], [23, 0]), day, 6, 22), null);
});

test('computeRoute: Abfahrt aus Termin, Verzögerung, zu spät, morgen', () => {
  const stops = [{ name: 'Start' }, { name: 'Sporthalle', minutes: 14, usual: 10, arrive_by: '07:50', stay: 3 }, { name: 'Bäcker', minutes: 12 }];
  const at = (h, m) => new Date(2026, 11, 10, h, m);
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  let r = mod.computeRoute(stops, at(7, 0), 5);
  assert.equal(hm(r.depart), '07:31'); // 07:50 − 14 min − 5 min Puffer
  assert.equal(r.late, false);
  assert.deepEqual(r.stops.map((s) => hm(s.eta)), ['07:31', '07:45', '08:00']); // 3 min Aufenthalt in der Sporthalle
  assert.equal(r.total, 29);
  assert.equal(r.delay, 4);

  r = mod.computeRoute(stops, at(7, 40), 5);
  assert.equal(r.late, true);
  assert.equal(hm(r.stops[1].eta), '07:54');

  r = mod.computeRoute(stops, at(9, 0), 5);
  assert.equal(r.late, false);
  assert.equal(hm(r.depart), '07:31');
  assert.equal(r.depart.getDate(), 11);

  r = mod.computeRoute([{ name: 'A' }, { name: 'B', minutes: null, arrive_by: '07:50' }], at(7, 0));
  assert.equal(r.complete, false);
  assert.equal(r.stops[1].eta, null);
});

test('wasteDays: Attribut, Zahl, Datum und Text', () => {
  const now = new Date(2026, 11, 10, 22, 0);
  assert.equal(mod.wasteDays('egal', { daysTo: 3 }, now), 3);
  assert.equal(mod.wasteDays('0', {}, now), 0);
  assert.equal(mod.wasteDays('2026-12-11', {}, now), 1);
  assert.equal(mod.wasteDays('Restmüll am 15.12.2026', {}, now), 5);
  assert.equal(mod.wasteDays('Gelbe Tonne morgen', {}, now), 1);
  assert.equal(mod.wasteDays('übermorgen', {}, now), 2);
  assert.equal(mod.wasteDays('heute', {}, now), 0);
  assert.equal(mod.wasteDays('in 8 Tagen', {}, now), 8);
  assert.equal(mod.wasteDays('Biotonne', {}, now), null);
});

test('Müllabfuhr im Kopf: heute rot, nur Sensoren, fehlender Kalender', async () => {
  const make = async (config, states) => {
    const el = document.createElement('ha-start2-card');
    el.setConfig(config); document.body.appendChild(el);
    const hass = fakeHass([]); Object.assign(hass.states, states); el.hass = hass;
    await new Promise((r) => setTimeout(r, 20));
    const header = el.shadowRoot.getElementById('header'); el.remove();
    return header;
  };
  let h = await make({ waste: [{ entity: 'sensor.bio', name: 'Bio' }, { entity: 'sensor.rest', name: 'Restmüll' }] }, { 'sensor.bio': st('heute'), 'sensor.rest': st('heute') });
  assert.match(h.textContent, /Bio \+ Restmüll · heute/);
  assert.ok(h.querySelector('.pill.today'));
  h = await make({ waste: [{ entity: 'sensor.gone', name: 'Bio' }] }, {});
  assert.match(h.textContent, /Bio · nicht gefunden/);
  h = await make({ waste_calendar: 'calendar.nope' }, {});
  assert.match(h.textContent, /Kalender nicht gefunden/);
});

test('Karte rendert alle Blöcke, lädt Daten und lässt sich bedienen', async () => {
  const calls = [];
  const el = document.createElement('ha-start2-card');
  el.setConfig(CONFIG);
  document.body.appendChild(el);
  el.hass = fakeHass(calls);
  await new Promise((r) => setTimeout(r, 20));
  const root = el.shadowRoot; const text = (id) => root.getElementById(id).textContent;
  assert.equal(el.getAttribute('data-theme'), 'light');
  assert.match(text('header'), /Anna/); assert.match(text('header'), /Unterwegs/);
  assert.match(text('header'), /1 offen/); assert.match(text('header'), /Küchenfenster/);
  assert.match(text('day'), /Gelbe Tonne/); // ganztägig als Hinweis
  assert.match(text('day'), /Nicht geladen: calendar\.missing/);
  assert.match(text('tomorrow'), /Schwimmen/); assert.match(text('tomorrow'), /Bad/);
  assert.doesNotMatch(text('tomorrow'), /Turnen/);
  assert.match(text('shopping'), /Milch/); assert.doesNotMatch(text('shopping'), /Alt/);
  assert.match(text('covers'), /nicht gefunden/);
  assert.match(text('weather'), /70 %/); assert.match(text('weather'), /Regen/);
  // Müllabfuhr steht im Kopf: nächste Abholung hervorgehoben, danach die folgende
  assert.match(text('header'), /Gelbe Tonne · morgen/);
  assert.match(text('header'), /heute Abend rausstellen/);
  assert.ok(root.querySelector('#header .pill.soon'));
  for (const id of ['waste', 'energy', 'heating', 'info']) assert.equal(root.getElementById(id), null);
  assert.equal(root.querySelector('#day b b'), null); // Titel als Text, nicht als HTML
  assert.match(root.getElementById('cam').src, /camera_proxy_stream\/camera\.front_door\?token=tok/);

  // Spaltenreihenfolge: Wetter links, Haustür und Rollläden in der zweiten Spalte
  const colOf = (id) => [...root.querySelectorAll('.col')].findIndex((c) => c.querySelector('#' + id));
  assert.equal(colOf('weather'), 0);
  assert.equal(colOf('cam'), 1);
  assert.equal(colOf('covers'), 1);

  // Pendelroute: Sensorwert, Verzögerung und Umschalten
  assert.match(text('route'), /14 min · \+4/);
  assert.match(text('route'), /26 min gesamt/);
  root.querySelector('[data-action="variant"][data-i="1"]').click();
  assert.match(text('route'), /Fahrzeit fehlt/);
  assert.match(text('route'), /keine Daten/);

  const door = () => root.querySelector('[data-action="door"]');
  door().click();
  assert.equal(calls.filter((c) => c[0] === 'service').length, 0, 'erster Tipp öffnet nicht');
  assert.match(door().textContent, /Nochmal/);
  door().click();
  assert.deepEqual(calls.filter((c) => c[0] === 'service')[0], ['service', 'button', 'press', 'button.door_open']);
  root.querySelector('[data-action="cover"][data-dir="close"]').click();
  assert.deepEqual(calls.filter((c) => c[0] === 'service')[1], ['service', 'cover', 'close_cover', 'cover.ground_floor']);

  // Neue Konfiguration darf Klicks nicht verdoppeln; die gewählte Variante bleibt gemerkt.
  el.setConfig({ ...CONFIG, theme: 'dark' });
  assert.equal(el.getAttribute('data-theme'), 'dark');
  assert.match(text('route'), /Fahrzeit fehlt/);
  const n = calls.length;
  root.querySelector('[data-action="night"]').click();
  assert.equal(calls.length - n, 1);
  el.remove();
});

test('Leere Konfiguration rendert ohne Fehler; fehlerhafte Route wird abgelehnt', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({});
  document.body.appendChild(el);
  el.hass = fakeHass([]);
  await new Promise((r) => setTimeout(r, 20));
  assert.match(el.shadowRoot.getElementById('day').textContent, /Keine Kalender eingetragen/);
  for (const id of ['cam', 'shopping', 'route', 'tomorrow']) assert.equal(el.shadowRoot.getElementById(id), null);
  assert.doesNotMatch(el.shadowRoot.getElementById('header').textContent, /Müllabfuhr/);
  assert.throws(() => el.setConfig({ route: { variants: [{ stops: [{ name: 'A' }] }] } }), /mindestens zwei Halte/);
  el.remove();
});
