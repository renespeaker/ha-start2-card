import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

let mod;
before(async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://ha.local/' });
  for (const k of ['window', 'document', 'HTMLElement', 'customElements', 'CustomEvent', 'history']) globalThis[k] = dom.window[k];
  mod = await import('../dist/ha-start2-card.js');
});

const CONFIG = {
  persons: [{ entity: 'person.anna', key: 'A' }, { entity: 'person.ben', key: 'B' }],
  camera: 'camera.front_door', door_button: 'button.door_open', night_button: 'button.door_light',
  covers: [{ entity: 'cover.ground_floor', name: 'Erdgeschoss' }, { entity: 'cover.missing', name: 'Terrasse' }],
  batteries: [{ entity: 'sensor.phone_a_battery', name: 'Handy A' }, { entity: 'sensor.phone_b_battery', name: 'Handy B' }],
  calendars: [{ entity: 'calendar.family', key: 'F', name: 'Familie' }, { entity: 'calendar.missing', key: 'X' }],
  shopping: 'todo.shopping',
};

const st = (state, attributes = {}) => ({ state, attributes, last_changed: new Date().toISOString() });

function fakeHass(calls) {
  const today = new Date(); const y = today.getFullYear(); const m = String(today.getMonth() + 1).padStart(2, '0'); const d = String(today.getDate()).padStart(2, '0');
  return {
    themes: { darkMode: false },
    states: {
      'weather.forecast_home': st('cloudy', { temperature: 6.4 }),
      'person.anna': st('home', { friendly_name: 'Anna' }),
      'person.ben': st('not_home', { friendly_name: 'Ben' }),
      'camera.front_door': st('idle', { access_token: 'tok' }),
      'cover.ground_floor': st('open', { current_position: 100 }),
      'sensor.phone_a_battery': st('82'),
      'sensor.phone_b_battery': st('18'),
      'calendar.family': st('off'),
      'todo.shopping': st('2'),
    },
    callApi: async (method, path) => {
      calls.push(['api', path]);
      return [
        { summary: 'Turnen <b>', start: { dateTime: `${y}-${m}-${d}T16:30:00` }, end: { dateTime: `${y}-${m}-${d}T17:30:00` }, location: 'Sporthalle' },
        { summary: 'Gelbe Tonne', start: { date: `${y}-${m}-${d}` }, end: { date: `${y}-${m}-${String(Number(d)).padStart(2, '0')}` } },
      ];
    },
    callWS: async (msg) => { calls.push(['ws', msg.type]); return { items: [{ summary: 'Milch', status: 'needs_action' }, { summary: 'Alt', status: 'completed' }] }; },
    callService: (domain, service, data) => calls.push(['service', domain, service, data.entity_id]),
    connection: { subscribeMessage: (cb) => { cb({ forecast: [{ datetime: new Date().toISOString(), temperature: 7, templow: 3, condition: 'rainy' }, { datetime: new Date(Date.now() + 864e5).toISOString(), temperature: 5, templow: 1, condition: 'cloudy' }] }); return Promise.resolve(() => {}); } },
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

test('Karte rendert, lädt Daten und bedient Tür und Rollladen', async () => {
  const calls = [];
  const el = document.createElement('ha-start2-card');
  el.setConfig(CONFIG);
  document.body.appendChild(el);
  el.hass = fakeHass(calls);
  await new Promise((r) => setTimeout(r, 20));
  const root = el.shadowRoot;
  assert.equal(el.getAttribute('data-theme'), 'light');
  assert.match(root.getElementById('header').textContent, /Anna/);
  assert.match(root.getElementById('header').textContent, /Unterwegs/);
  assert.match(root.getElementById('calendar').textContent, /Turnen <b>/); // als Text, nicht als HTML
  assert.equal(root.getElementById('calendar').querySelector('b b'), null);
  assert.match(root.getElementById('calendar').textContent, /Nicht geladen/); // fehlende Kalender werden genannt
  assert.match(root.getElementById('shopping').textContent, /Milch/);
  assert.doesNotMatch(root.getElementById('shopping').textContent, /Alt/);
  assert.match(root.getElementById('covers').textContent, /nicht gefunden/); // Terrasse fehlt im Fake
  assert.match(root.getElementById('cam').src, /camera_proxy_stream\/camera\.front_door\?token=tok/);

  const door = () => root.querySelector('[data-action="door"]');
  door().click();
  assert.equal(calls.filter((c) => c[0] === 'service').length, 0, 'erster Tipp öffnet nicht');
  assert.match(door().textContent, /Nochmal/);
  door().click();
  assert.deepEqual(calls.filter((c) => c[0] === 'service')[0], ['service', 'button', 'press', 'button.door_open']);

  root.querySelector('[data-action="cover"][data-dir="close"]').click();
  assert.deepEqual(calls.filter((c) => c[0] === 'service')[1], ['service', 'cover', 'close_cover', 'cover.ground_floor']);

  // Neue Konfiguration darf Klicks nicht verdoppeln.
  el.setConfig({ ...CONFIG, theme: 'dark' });
  assert.equal(el.getAttribute('data-theme'), 'dark');
  const before = calls.length;
  root.querySelector('[data-action="night"]').click();
  assert.equal(calls.length - before, 1);
  el.remove();
});

test('Leere Konfiguration rendert ohne Fehler', async () => {
  const el = document.createElement('ha-start2-card');
  el.setConfig({});
  document.body.appendChild(el);
  el.hass = fakeHass([]);
  await new Promise((r) => setTimeout(r, 20));
  assert.match(el.shadowRoot.getElementById('calendar').textContent, /Keine Kalender eingetragen/);
  assert.equal(el.shadowRoot.getElementById('cam'), null);
  assert.equal(el.shadowRoot.getElementById('shopping'), null);
  el.remove();
});
