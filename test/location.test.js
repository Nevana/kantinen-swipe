// Standorte: Menü-Aufbereitung gegen eine Fake-Upstream-API (kein Netz zu Upstream nötig).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from './helpers.js';
import { LOCATIONS, DEFAULT_LOCATION } from '../locations.js';

const DUS = LOCATIONS.find((l) => l.id === 'dus').restaurants[0];
const FFM = LOCATIONS.find((l) => l.id === 'ffm').restaurants[0];
const HAN = LOCATIONS.find((l) => l.id === 'han').restaurants[0];

const detail = (id, name, guestDescription, extra = {}) => ({
  id, name, guestDescription, validFrom: '2026-12-09T00:00:00', validUntil: '2026-12-09T23:59:59', hasImage: true, allergenIds: [62], ...extra,
});
const entry = (articleId, slot, d, lists = []) => ({ article_ID: articleId, isPageBreak: false, article: { id: articleId, name: slot, articleListIds: lists, articleDetail: d, isRefund: false } });

// Düsseldorf: name = Slot („Kochstudio Mittwoch KW50“), das Gericht steht in guestDescription
const DUS_ENTRIES = [
  entry('a1', 'Kochstudio', detail(1, 'Kochstudio Mittwoch KW50', '  Entenbrust vom Plancha\n auf Rotkohl  ')),
  entry('a2', 'Klassiker', detail(2, 'Klassiker Mittwoch KW50', 'Rindergulasch mit Nudeln')),
  entry('a3', 'Manufaktur', detail(3, 'Manufaktur Mittwoch KW50', 'Orientalische Bowl')),
  entry('a4', 'Suppe Groß', detail(4, 'Suppe groß Mittwoch KW50', 'Tomatencreme Suppe ')),
  entry('a5', 'Suppe klein', detail(5, 'Suppe klein Mittwoch KW50', 'Tomatencreme Suppe ')),
  entry('a6', 'Beilage klein', detail(6, 'Beilage klein', 'Beilage klein', { validFrom: '2026-01-01T00:00:00', validUntil: '2027-01-01T00:00:00' })),
];
// Frankfurt: name = Gericht, Beschreibung = Zusatz
const FFM_ENTRIES = [entry('f1', 'Pasta 1 BR / F', detail(11, 'Linguine | Pesto', 'Linguine | Pesto | Pinienkerne'))];

// Hannover: wie Düsseldorf (name = Slot, Gericht in guestDescription), Slots mit „/ H“
const HAN_ENTRIES = [
  entry('h1', 'Veggie / H', detail(21, 'Vegetarisch', 'Sellerieschnitzel | rote Paprikasauce')),
  entry('h2', 'Global / H', detail(22, 'Global', 'Rindergulasch | Spirelli')),
  entry('h3', 'Kohlenhydrate / H', detail(23, 'Kohlenhydrate', 'Langkornreis')),
  entry('h4', 'Gemüse / H', detail(24, 'Gemüse', 'Blumenkohl | geröstet')),
  entry('h5', 'Dessert / H', detail(25, 'Dessert', 'Joghurt | Banane')),
  entry('h6', 'Tagessuppe / H', detail(26, 'Tagessuppe', 'Erbsencreme')),
  entry('h7', 'Aktion / H', detail(27, 'Aktion', '"Pizza Speciale"')),
  entry('h8', 'Salat Waage / H', detail(28, 'Salatbuffet', 'Frische Salate pro kg', { validFrom: '2026-01-01T00:00:00', validUntil: '2027-01-01T00:00:00' })),
];

const upstreamCalls = [];
const priceBodies = [];
let fake, srv;
before(async () => {
  fake = http.createServer((req, res) => {
    upstreamCalls.push(req.url);
    const m = req.url.match(/^\/DigitalSignage\/v1\/screen\/(\d+)\/article\?restaurantId=([^&]+)/);
    const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (m) return json(m[2] === DUS.id ? (m[1] === String(DUS.screenId) ? DUS_ENTRIES : []) : m[2] === FFM.id ? FFM_ENTRIES : m[2] === HAN.id ? (m[1] === String(HAN.screenId) ? HAN_ENTRIES : []) : []);
    if (req.url.startsWith('/DigitalSignage/v1/allergens')) return json([{ id: 62, name: 'Vegetarisch', shortName: 'Veg' }]);
    if (req.url.startsWith('/Articles/v1/price')) {
      // wie die echte API: nur in Düsseldorf liefert die 100-%-absolut-Stufe den internen Preis, dort zählt die 67-%-absolut-Stufe
      let body = '';
      req.on('data', (c) => (body += c)).on('end', () => {
        const { priceLevel_IDs: levels, article_IDs: ids } = JSON.parse(body);
        priceBodies.push(levels);
        const price = { 'b680b207-350a-4fec-9d52-d4dfae818161': 5, '5c59f946-72ba-4d12-8ab0-93be98457401': req.url.includes(DUS.id) ? 5 : 10, '46483977-5647-4cdc-bd23-d6b134f1972e': req.url.includes(DUS.id) ? 8.35 : 5 };
        json(ids.flatMap((article_ID) => levels.map((priceLevel_ID) => ({ article_ID, priceLevel_ID, grossPrice: price[priceLevel_ID] }))));
      });
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  srv = await startServer({ UPSTREAM_URL: `http://127.0.0.1:${fake.address().port}` });
});
after(() => { srv?.stop(); fake?.close(); });

const menu = async (q) => (await fetch(`${srv.base}/api/menu?date=2026-12-09${q}`)).json();

test('Standort-Liste: eindeutige IDs, Standard ist der erste Standort', () => {
  const ids = LOCATIONS.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(DEFAULT_LOCATION, ids[0]);
  const rest = LOCATIONS.flatMap((l) => l.restaurants.map((r) => r.id));
  assert.equal(new Set(rest).size, rest.length, 'Restaurant-IDs doppelt');
});

test('/api/menu: ohne location gilt Frankfurt, unbekannter Standort gibt 400', async () => {
  const m = await menu('');
  assert.equal(m.location, 'ffm');
  assert.ok(m.restaurants.every((r) => r.name.startsWith('Frankfurt')));
  const r = await fetch(`${srv.base}/api/menu?date=2026-12-09&location=bremen`);
  assert.equal(r.status, 400);
  assert.equal((await fetch(`${srv.base}/api/menu?date=2026-12-09&location=`)).status, 200); // leer = Standard
});

test('Düsseldorf liefert nur Düsseldorfer Restaurants und fragt nur deren Screens ab', async () => {
  upstreamCalls.length = 0;
  const m = await menu('&location=dus');
  assert.equal(m.location, 'dus');
  assert.deepEqual(m.restaurants.map((r) => r.id), [DUS.id]);
  assert.ok(m.dishes.every((d) => d.restaurantId === DUS.id));
  const screens = upstreamCalls.filter((u) => u.includes('/screen/'));
  assert.equal(screens.length, 1);
  assert.match(screens[0], new RegExp(`/screen/${DUS.screenId}/article\\?restaurantId=${DUS.id}`));
});

test('Düsseldorf: Gericht kommt aus guestDescription, nicht aus dem Slot-Namen', async () => {
  const m = await menu('&location=dus');
  const names = m.dishes.map((d) => d.name);
  assert.ok(names.includes('Entenbrust vom Plancha auf Rotkohl'), names.join('|')); // Leerraum zusammengezogen
  assert.ok(names.includes('Rindergulasch mit Nudeln'));
  assert.ok(!names.some((n) => /KW\d+/.test(n)), 'Slot-Name als Gerichtsname');
  assert.ok(m.dishes.every((d) => d.description === ''));
  assert.ok(m.dishes.every((d) => !('slot' in d)), 'internes Feld slot geleakt');
  assert.ok(names.includes('Beilage klein'), 'Fallback auf den Namen');
});

test('Düsseldorf: Kategorien aus den Slot-Namen, gleiche Suppe in zwei Größen bleibt unterscheidbar', async () => {
  const m = await menu('&location=dus');
  const cat = Object.fromEntries(m.dishes.map((d) => [d.name, d.category]));
  assert.equal(cat['Entenbrust vom Plancha auf Rotkohl'], 'Hauptgericht'); // Kochstudio
  assert.equal(cat['Rindergulasch mit Nudeln'], 'Hauptgericht'); // Klassiker
  assert.equal(cat['Orientalische Bowl'], 'Hauptgericht'); // Manufaktur
  assert.equal(cat['Beilage klein'], 'Beilage');
  assert.equal(cat['Tomatencreme Suppe (Groß)'], 'Suppe');
  assert.equal(cat['Tomatencreme Suppe (klein)'], 'Suppe');
  assert.equal(new Set(m.dishes.map((d) => d.key)).size, m.dishes.length);
});

test('Hannover: eigenes Restaurant, Kategorien aus den „/ H“-Slots, Standardpreisstufen', async () => {
  const m = await menu('&location=han');
  assert.equal(m.location, 'han');
  assert.deepEqual(m.restaurants.map((r) => r.id), [HAN.id]);
  assert.ok(m.dishes.every((d) => d.restaurantId === HAN.id));
  const cat = Object.fromEntries(m.dishes.map((d) => [d.name, d.category]));
  assert.equal(cat['Sellerieschnitzel | rote Paprikasauce'], 'Hauptgericht'); // Veggie
  assert.equal(cat['Rindergulasch | Spirelli'], 'Hauptgericht'); // Global
  assert.equal(cat['Langkornreis'], 'Beilage'); // Kohlenhydrate
  assert.equal(cat['Blumenkohl | geröstet'], 'Beilage'); // Gemüse
  assert.equal(cat['Joghurt | Banane'], 'Dessert');
  assert.equal(cat['Erbsencreme'], 'Suppe'); // Tagessuppe
  assert.equal(cat['"Pizza Speciale"'], 'Hauptgericht'); // Aktion
  assert.equal(cat['Frische Salate pro kg'], 'Salat'); // Salat Waage
  assert.ok(m.dishes.every((d) => d.priceIntern === 5 && d.priceExtern === 10)); // 100-%-absolut-Stufe wie Frankfurt
});

test('Frankfurt behält Name und Beschreibung wie bisher', async () => {
  const m = await menu('&location=ffm');
  assert.equal(m.dishes[0].name, 'Linguine | Pesto');
  assert.equal(m.dishes[0].description, 'Pinienkerne');
  assert.equal(m.dishes[0].category, 'Hauptgericht');
});

test('Standorte werden getrennt gecacht', async () => {
  const a = await menu('&location=dus');
  const b = await menu('&location=ffm');
  assert.notEqual(a.restaurants[0].id, b.restaurants[0].id);
  assert.equal((await menu('&location=dus')).restaurants[0].id, DUS.id);
});

test('/api/image erlaubt auch das Hannoveraner Restaurant (Whitelist)', async () => {
  assert.equal((await fetch(`${srv.base}/api/image/${HAN.id}/abc`)).status, 400); // 400 wegen nicht numerischer ID, nicht wegen Whitelist
});

test('/api/image erlaubt auch das Düsseldorfer Restaurant (Whitelist), nicht fremde IDs', async () => {
  const ok = await fetch(`${srv.base}/api/image/${DUS.id}/abc`); // 400 wegen nicht numerischer ID, nicht wegen Whitelist
  assert.equal(ok.status, 400);
  const r = await fetch(`${srv.base}/api/image/${DUS.id}/1`);
  assert.equal(r.status, 404); // Whitelist ok, Fake-API liefert kein Bild
  assert.equal((await fetch(`${srv.base}/api/image/43AE11E4-755F-4334-B2A8-22BBE899F883/1`)).status, 400); // Hannover Kaffeeautomat: nicht freigegeben
});

test('Externe Preise: Düsseldorf nutzt die 67-%-Stufe, Frankfurt die 100-%-Stufe', async () => {
  const dus = await menu('&location=dus');
  assert.ok(dus.dishes.length > 0);
  assert.ok(dus.dishes.every((d) => d.priceIntern === 5 && d.priceExtern === 8.35), JSON.stringify(dus.dishes.map((d) => [d.priceIntern, d.priceExtern])));
  const ffm = await menu('&location=ffm');
  assert.ok(ffm.dishes.every((d) => d.priceIntern === 5 && d.priceExtern === 10));
  assert.ok(priceBodies.some((l) => l.includes('46483977-5647-4cdc-bd23-d6b134f1972e')));
});
