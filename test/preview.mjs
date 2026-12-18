// Vorschau-Bilder mit ausgedachten Beispieldaten: node test/preview.mjs  → docs/vorschau*.png
// Personen, Termine, Strecken und Werte sind erfunden; das Kamerabild ist ein gezeichneter Platzhalter.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const card = readFileSync('dist/ha-start2-card.js', 'utf8');
const NOW = new Date('2026-12-17T07:12:00+01:00');

const CONFIG = {
  height: '1024px',
  camera: 'camera.haustuer', door_button: 'button.tuer_oeffnen', night_button: 'button.tuer_licht',
  persons: [
    { entity: 'person.alex', key: 'A', color: '#6CB6FF', name: 'Alex' },
    { entity: 'person.sam', key: 'S', color: '#F2A65A', name: 'Sam' },
    { entity: 'person.kim', key: 'K', color: '#7FCB8A', name: 'Kim' },
  ],
  calendars: [
    { entity: 'calendar.alex', key: 'A', color: '#6CB6FF', name: 'Alex' },
    { entity: 'calendar.sam', key: 'S', color: '#F2A65A', name: 'Sam' },
    { entity: 'calendar.kim', key: 'K', color: '#7FCB8A', name: 'Kim' },
  ],
  home_status: [{ entity: 'binary_sensor.terrassentuer', name: 'Terrassentür' }, { entity: 'binary_sensor.kuechenfenster', name: 'Küchenfenster' }, { entity: 'binary_sensor.garagentor', name: 'Garagentor' }],
  covers: [{ entity: 'cover.erdgeschoss', name: 'Erdgeschoss' }, { entity: 'cover.obergeschoss', name: 'Obergeschoss' }],
  batteries: [{ entity: 'sensor.handy_alex_akku', name: 'Alex', key: 'A', color: '#6CB6FF' }, { entity: 'sensor.handy_sam_akku', name: 'Sam', key: 'S', color: '#F2A65A' }, { entity: 'sensor.hausspeicher', name: 'Speicher' }],
  shopping: 'todo.einkauf',
  waste_calendar: 'calendar.abfall',
  events: [{ entity: 'binary_sensor.briefkasten', name: 'Briefkasten' }, { entity: 'binary_sensor.waschmaschine_fertig', name: 'Waschmaschine fertig' }],
  route: {
    title: 'Pendelroute heute',
    variants: [
      { name: 'Home-Office', stops: [{ name: 'Zuhause', info: 'Start' }, { name: 'Sporthalle', info: 'bis 07:50', travel: 'sensor.fahrzeit_sporthalle', usual: 12, arrive_by: '07:50', stay: 3 }, { name: 'Bäcker', travel: 'sensor.fahrzeit_baecker', usual: 6, stay: 5 }, { name: 'Zuhause', info: 'Home-Office', travel: 9 }] },
      { name: 'Büro', stops: [{ name: 'Zuhause' }, { name: 'Büro', travel: 'sensor.fahrzeit_buero', usual: 22, arrive_by: '08:30' }] },
    ],
  },
};

function makeHass(dark) {
  const at = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
  const st = (state, attributes = {}, min = 30) => ({ state, attributes, last_changed: at(min), last_updated: at(min) });
  const d = (n, h = 0, m = 0) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n, h, m);
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const loc = (x) => `${iso(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}:00`;
  const ev = (summary, a, b) => ({ summary, start: { dateTime: loc(a) }, end: { dateTime: loc(b) } });
  const allDay = (summary, n) => ({ summary, start: { date: iso(d(n)) }, end: { date: iso(d(n + 1)) } });
  const CAL = {
    'calendar.alex': [ev('Team-Runde', d(0, 9), d(0, 10)), ev('Zahnarzt', d(0, 15, 30), d(0, 16, 15)), ev('Laufen', d(1, 7), d(1, 8))],
    'calendar.sam': [ev('Büro', d(0, 8, 30), d(0, 16)), allDay('Urlaubstag', 1)],
    'calendar.kim': [ev('Sport', d(0, 8), d(0, 12, 30)), ev('Musikschule', d(0, 16, 30), d(0, 17, 30)), ev('Ausflug', d(1, 9), d(1, 14))],
    'calendar.abfall': [allDay('Gelbe Tonne', 1), allDay('Restmüll', 5)],
  };
  return {
    themes: { darkMode: dark },
    states: {
      'weather.forecast_home': st('rainy', { temperature: 5.6, wind_speed: 26, humidity: 88 }),
      'sun.sun': st('below_horizon', { next_rising: d(0, 8, 22).toISOString(), next_setting: d(0, 16, 28).toISOString() }),
      'person.alex': st('home', { friendly_name: 'Alex' }, 600), 'person.sam': st('home', { friendly_name: 'Sam' }, 600), 'person.kim': st('home', { friendly_name: 'Kim' }, 600),
      'binary_sensor.terrassentuer': st('off', {}, 500), 'binary_sensor.kuechenfenster': st('on', {}, 14), 'binary_sensor.garagentor': st('off', {}, 700),
      'camera.haustuer': st('idle', { access_token: 'x' }),
      'cover.erdgeschoss': st('open', { current_position: 100 }), 'cover.obergeschoss': st('closed', { current_position: 0 }),
      'sensor.handy_alex_akku': st('82', { unit_of_measurement: '%' }), 'sensor.handy_sam_akku': st('18', { unit_of_measurement: '%' }), 'sensor.hausspeicher': st('64', { unit_of_measurement: '%' }),
      'calendar.alex': st('off'), 'calendar.sam': st('off'), 'calendar.kim': st('off'), 'calendar.abfall': st('off'),
      'todo.einkauf': st('4'),
      'binary_sensor.briefkasten': st('off', {}, 960), 'binary_sensor.waschmaschine_fertig': st('on', {}, 35),
      'sensor.fahrzeit_sporthalle': st('15', { unit_of_measurement: 'min' }), 'sensor.fahrzeit_baecker': st('6', { unit_of_measurement: 'min' }), 'sensor.fahrzeit_buero': st('27', { unit_of_measurement: 'min' }),
    },
    callApi: async (method, path) => CAL[path.split('?')[0].replace('calendars/', '')] || [],
    callWS: async () => ({ items: ['Milch', 'Brot', 'Äpfel', 'Kaffee'].map((summary) => ({ summary, status: 'needs_action' })) }),
    callService: () => {},
    connection: {
      subscribeMessage: (cb, msg) => {
        const day = (n, t, lo, c) => ({ datetime: d(n, 12).toISOString(), temperature: t, templow: lo, condition: c, precipitation_probability: 60 });
        setTimeout(() => cb({ forecast: msg.forecast_type === 'daily' ? [day(0, 8, 2, 'rainy'), day(1, 6, 1, 'partlycloudy'), day(2, 3, -1, 'rainy'), day(3, 5, -3, 'sunny')] : Array.from({ length: 12 }, (_, i) => ({ datetime: new Date(NOW.getTime() + i * 3600000).toISOString(), temperature: 6 - i * 0.2, precipitation_probability: i < 4 ? 80 : 10, condition: i < 4 ? 'rainy' : 'cloudy' })) }), 10);
        return Promise.resolve(() => {});
      },
    },
  };
}

const CAM = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2731"/><stop offset="1" stop-color="#2c3640"/></linearGradient><radialGradient id="l" cx="0.5" cy="0.35" r="0.4"><stop offset="0" stop-color="#e8d9b0" stop-opacity=".5"/><stop offset="1" stop-color="#e8d9b0" stop-opacity="0"/></radialGradient></defs><rect width="640" height="360" fill="url(#s)"/><rect y="210" width="640" height="150" fill="#303840"/><rect width="640" height="360" fill="url(#l)"/></svg>`;

const shots = [['docs/vorschau.png', false], ['docs/vorschau-dunkel.png', true]];
const browser = await chromium.launch();
for (const [file, dark] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: Number(process.env.DSF || 1), timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
  await page.route('**/*', (r) => (r.request().url().includes('camera_proxy') ? r.fulfill({ contentType: 'image/svg+xml', body: CAM }) : r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><body></body>' })));
  await page.goto('http://preview.local/');
  await page.setContent(`<html><head><meta charset="utf-8"></head><body style="margin:0"><div id="w" style="width:1280px;height:1024px"></div>
    <script type="module">${card}</script><script type="module">
    const NOW = new Date(${NOW.getTime()});
    const el = document.createElement('ha-start2-card');
    el.setConfig(${JSON.stringify({ ...CONFIG, theme: dark ? 'dark' : 'light' })});
    document.getElementById('w').appendChild(el);
    el.hass = (${makeHass.toString()})(${dark});
    </script></body></html>`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: file });
  await ctx.close();
  console.log(file);
}
await browser.close();
