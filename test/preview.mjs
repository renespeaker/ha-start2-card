// Vorschau-Bilder mit ausgedachten Beispieldaten: node test/preview.mjs  → docs/vorschau*.png
// Personen, Termine, Strecken und Werte sind erfunden. Die Verkehrskarte ist ein gezeichneter Platzhalter.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const card = readFileSync('dist/ha-start2-card.js', 'utf8');
const NOW = new Date('2026-12-17T07:12:00+01:00');

const CONFIG = {
  height: '1024px',
  weather: 'weather.forecast_home',
  waste_calendar: 'calendar.abfall',
  map_url: 'http://map.local/',
  route: {
    variants: [
      { name: 'Büro', stops: [
        { name: 'Zuhause' },
        { name: 'Schule', info: 'Mia', travel: 'sensor.fahrzeit_schule', usual: 12, arrive_by: '07:50', stay: 2 },
        { name: 'KiTa', info: 'Ben', travel: 'sensor.fahrzeit_kita', usual: 7, stay: 5 },
        { name: 'Bäcker', travel: 4, usual: 4, stay: 3 },
        { name: 'Büro', info: 'Alex', travel: 'sensor.fahrzeit_buero', usual: 18 },
      ] },
      { name: 'Home-Office', stops: [
        { name: 'Zuhause' },
        { name: 'Schule', info: 'Mia', travel: 'sensor.fahrzeit_schule', usual: 12, arrive_by: '07:50', stay: 2 },
        { name: 'KiTa', info: 'Ben', travel: 'sensor.fahrzeit_kita', usual: 7, stay: 5 },
        { name: 'Zuhause', info: 'Home-Office', travel: 9, usual: 9 },
      ] },
    ],
  },
  school: { name: 'Mia', lessons: 'calendar.stundenplan', dates: 'calendar.schultermine' },
  kita: { name: 'Ben', calendar: 'calendar.kita' },
  family: [{ entity: 'calendar.familie', name: 'Familie' }, { entity: 'calendar.alex', name: 'Alex' }, { entity: 'calendar.sam', name: 'Sam' }],
  batteries: [
    { entity: 'sensor.handy_alex_akku', name: 'Alex' }, { entity: 'sensor.handy_sam_akku', name: 'Sam' },
    { entity: 'sensor.handy_mia_akku', name: 'Mia' }, { entity: 'sensor.tablet_akku', name: 'Tablet' },
  ],
};

function makeHass(dark) {
  const st = (state, attributes = {}) => ({ state, attributes, last_changed: new Date(NOW).toISOString(), last_updated: new Date(NOW).toISOString() });
  const d = (n, h = 0, m = 0) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n, h, m);
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const loc = (x) => `${iso(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}:00`;
  const ev = (summary, a, b, description) => ({ summary, description, start: { dateTime: loc(a) }, end: { dateTime: loc(b) } });
  const allDay = (summary, n, days = 1) => ({ summary, start: { date: iso(d(n)) }, end: { date: iso(d(n + days)) } });
  // Stundenplan Mo–Fr dieser Woche (heute ist Donnerstag)
  const slots = [[8, 0, 8, 45], [8, 50, 9, 35], [9, 55, 10, 40], [10, 45, 11, 30], [11, 45, 12, 30], [12, 30, 13, 15]];
  const plan = {
    '-3': ['Deutsch', 'Mathe', 'Sachkunde', 'Englisch', 'Kunst', 'Kunst'],
    '-2': ['Mathe', 'Deutsch', 'Sport', 'Sport', 'Musik'],
    '-1': ['Deutsch', 'Deutsch', 'Mathe', 'Religion', 'Sachkunde', 'Englisch'],
    0: ['Mathe', 'Deutsch', 'Sport', 'Englisch', 'Sachkunde', 'Musik'],
    1: ['Deutsch', 'Klassenfeier', 'Klassenfeier', 'Klassenfeier'],
  };
  const notes = { '0-0': 'Hausaufgabe S. 42', '0-2': 'Turnbeutel' };
  const lessons = Object.entries(plan).flatMap(([n, subj]) => subj.map((s, i) => {
    const [h1, m1, h2, m2] = slots[i];
    return ev(s, d(Number(n), h1, m1), d(Number(n), h2, m2), notes[`${n}-${i}`]);
  }));
  const CAL = {
    'calendar.stundenplan': lessons,
    'calendar.schultermine': [ev('Letzter Schultag, Zeugnis', d(1, 8), d(1, 11, 30)), allDay('Weihnachtsferien', 2, 17), ev('Elternsprechtag', d(27, 15), d(27, 18)), allDay('Schwimmfest', 25)],
    'calendar.kita': [ev('Ausflug Weihnachtsmarkt', d(0, 9), d(0, 12), 'bis 09:00 da sein'), ev('Weihnachtsfeier mit Eltern', d(4, 15), d(4, 17)), allDay('Schließtag', 12)],
    'calendar.familie': [ev('Oma zum Essen', d(0, 18, 30), d(0, 20)), allDay('Weihnachtsbaum holen', 2), allDay('Geburtstag Mia', 12), allDay('Urlaub am Meer', 101, 7), ev('Kino', d(-2, 19), d(-2, 21))],
    'calendar.alex': [ev('Zahnarzt', d(0, 16, 30), d(0, 17, 15)), ev('Laufen', d(1, 7), d(1, 8))],
    'calendar.sam': [ev('Elternabend Musikschule', d(1, 19), d(1, 20, 30)), ev('Friseur', d(-1, 15), d(-1, 16))],
    'calendar.abfall': [allDay('Gelbe Tonne', 1), allDay('Restmüll', 5)],
  };
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const t = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), 7 + i);
    const h = t.getHours();
    const temp = [3.4, 3.6, 4.2, 5.1, 6.0, 6.8, 7.2, 7.4, 7.1, 6.4, 5.8, 5.2, 4.8][Math.min(12, i)];
    const wet = h >= 15 && h <= 20;
    return { datetime: t.toISOString(), temperature: temp, condition: wet ? 'rainy' : h < 9 ? 'cloudy' : 'partlycloudy', precipitation: wet ? (h === 17 ? 1.4 : 0.6) : 0, precipitation_probability: wet ? (h === 17 ? 80 : 60) : h === 13 ? 20 : 10 };
  });
  return {
    themes: { darkMode: dark },
    states: {
      'weather.forecast_home': st('cloudy', { temperature: 3.4, apparent_temperature: 0, wind_speed: 14, humidity: 88 }),
      'sun.sun': st('above_horizon', { next_rising: d(1, 8, 22).toISOString(), next_setting: d(0, 16, 28).toISOString() }),
      'sensor.fahrzeit_schule': st('15'), 'sensor.fahrzeit_kita': st('7'), 'sensor.fahrzeit_buero': st('16'),
      'todo.einkauf': st('5', { friendly_name: 'Einkauf' }), 'sensor.handy_alex_akku': st('82'), 'sensor.handy_sam_akku': st('64'), 'sensor.handy_mia_akku': st('41'), 'sensor.tablet_akku': st('14'),
      ...Object.fromEntries(Object.keys(CAL).map((k) => [k, st('off')])),
    },
    callApi: async (method, path) => CAL[path.split('?')[0].replace('calendars/', '')] || [],
    callWS: async () => ({ items: ['Milch', 'Brot', 'Äpfel', 'Kaffee', 'Backpapier'].map((summary) => ({ summary, status: 'needs_action' })) }),
    callService: () => {},
    connection: {
      subscribeMessage: (cb) => { setTimeout(() => cb({ forecast: hourly }), 10); return Promise.resolve(() => {}); },
    },
  };
}

const MAP = (dark) => `<!doctype html><body style="margin:0;background:${dark ? '#1a2128' : '#e9edf0'}"><svg width="600" height="300" viewBox="0 0 600 300" xmlns="http://www.w3.org/2000/svg">
<g stroke="${dark ? '#2a343e' : '#ffffff'}" stroke-width="10" fill="none"><path d="M0 70H600M0 210H600M120 0V300M330 0V300M480 0V300"/><path d="M0 280L600 20" stroke-width="16"/></g>
<g fill="${dark ? '#24303a' : '#dfe6dc'}"><rect x="140" y="90" width="170" height="100" rx="8"/><rect x="350" y="230" width="110" height="60" rx="8"/></g>
<g fill="none" stroke-linecap="round" stroke-width="12"><path d="M60 250L120 210H330" stroke="#1E9E7A"/><path d="M330 210V70" stroke="#F2B544"/><path d="M330 70H480V20" stroke="#1E9E7A"/></g>
<g fill="${dark ? '#E8EEF2' : '#16202A'}"><circle cx="60" cy="250" r="12"/><circle cx="480" cy="20" r="12"/></g></svg></body>`;

const shots = [['docs/vorschau.png', false], ['docs/vorschau-dunkel.png', true]];
const browser = await chromium.launch();
for (const [file, dark] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: Number(process.env.DSF || 1), timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
  await page.route('**/*', (r) => (r.request().url().includes('map.local') ? r.fulfill({ contentType: 'text/html', body: MAP(dark) }) : r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><body></body>' })));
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
