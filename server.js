// Kantinen-Swipe – winziger Server: statische Dateien + Proxy/Aufbereitung der Upstream-API.
// Keine Dependencies, Node >= 18.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimateKcal, estimateProtein, estimateFat } from './kcal.js';
import { classifyDiet } from './diet.js';
import { LOCATIONS, DEFAULT_LOCATION } from './locations.js';
import { securityHeaders, supabaseConfig } from './headers.js';

const PORT = process.env.PORT || 3000;
const UPSTREAM = process.env.UPSTREAM_URL || 'https://gw-dzbank.ventopay.cloud'; // UPSTREAM_URL nur für Tests (Fake-API)
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
// Anonyme Statistik: mit SUPABASE_URL und SUPABASE_PUBLISHABLE_KEY liefert /config.json { url, key }, sonst {} (Statistik aus, kein 404 in der Konsole).
const SUPABASE = supabaseConfig();
const HEADERS = securityHeaders(SUPABASE?.url);

const LOCATION_IDS = new Set(LOCATIONS.map((l) => l.id));
const RESTAURANTS = LOCATIONS.flatMap((l) => l.restaurants);
const RESTAURANT_IDS = new Set(RESTAURANTS.map((r) => r.id));

const PRICE_INTERN = 'b680b207-350a-4fec-9d52-d4dfae818161';
const PRICE_EXTERN = '5c59f946-72ba-4d12-8ab0-93be98457401';
const LABEL_IDS = new Set([55, 58, 59, 60, 61, 62, 63]);

const MENU_TTL = 10 * 60 * 1000;
const IMAGE_TTL = 24 * 60 * 60 * 1000;
const ALLERGEN_TTL = 24 * 60 * 60 * 1000;
const PARTIAL_MENU_TTL = 30 * 1000; // Teil-Ergebnis (ein Bistro ausgefallen) nur kurz cachen
const MAX_PENDING = 60 * 1000; // so lange darf eine laufende Anfrage geteilt werden

// ---------- Cache ----------
const MAX_CACHE_ENTRIES = 500; // Obergrenze, damit der Speicher nicht unbegrenzt wächst (Bilder sind groß)
const cache = new Map(); // key -> { expires, value }  (value kann auch ein Promise sein)
// ttl: Millisekunden oder Funktion (Ergebnis) -> Millisekunden, z. B. um Teil-Ergebnisse kürzer zu cachen.
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const p = fn();
  const entry = { expires: Date.now() + (typeof ttl === 'function' ? MAX_PENDING : ttl), value: p };
  cache.set(key, entry);
  while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value); // älteste Einträge zuerst (Map behält die Einfügereihenfolge)
  try {
    const value = await p;
    if (typeof ttl === 'function') entry.expires = Date.now() + ttl(value);
    return value;
  } catch (err) {
    if (cache.get(key) === entry) cache.delete(key); // Fehler nicht cachen
    throw err;
  }
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
}, 10 * 60 * 1000).unref();

// ---------- Upstream ----------
async function upstream(pathAndQuery, { method = 'GET', body } = {}) {
  const url = UPSTREAM + pathAndQuery;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'text/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error(`[upstream] ${method} ${url} fehlgeschlagen: ${err.name}: ${err.message}`);
    throw err;
  }
  if (!res.ok) {
    const msg = `[upstream] ${method} ${url} -> HTTP ${res.status}`;
    console.error(msg);
    throw new Error(msg);
  }
  return res.json();
}

function getAllergens() {
  return cached('allergens', ALLERGEN_TTL, async () => {
    const list = await upstream(`/DigitalSignage/v1/allergens?restaurantId=${RESTAURANTS[0].id}`); // gilt für alle Standorte
    const map = new Map();
    for (const a of list) map.set(a.id, { id: a.id, shortName: a.shortName, name: a.name }); // symbol bewusst weggelassen
    return map;
  });
}

// Bilder gibt es nur zu Gerichten, die im Menü vorkamen: sonst ließe sich der Upstream mit beliebigen IDs beschäftigen.
const knownImages = new Set(); // `${restaurantId}:${detailId}`

const round2 = (p) => Math.round(p * 100) / 100;

// Normalisiert "a| b |c" -> "a | b | c", damit Name und Beschreibung vergleichbar sind.
const normPipes = (s) => s.split('|').map((x) => x.trim()).filter(Boolean).join(' | ');

// ---------- Kategorien ----------
// Die API liefert keine Kategorie am Gericht, aber jeder Eintrag hängt an einem Kassen-"Slot"
// (article.name, z. B. "Pasta 1 BR / F", "Beilage 2 0,85 € BR / F", "Tagessuppe BR / F").
// Über den Slot-Namen wird kategorisiert. Reihenfolge = Anzeigereihenfolge im Filter.
export const CATEGORIES = ['Hauptgericht', 'Suppe', 'Salat', 'Beilage', 'Dessert', 'Snack', 'Getränk'];
const CATEGORY_RULES = [
  [/suppe/i, 'Suppe'],
  [/salatteller|salatbar|salat waage/i, 'Salat'],
  [/beilage|gemüse|topping|kohlenhydrate/i, 'Beilage'],
  [/dessert/i, 'Dessert'],
  [/lemonade|limonade|smoothie|getränk|drink|kaffee/i, 'Getränk'],
  [/snack|joghurt|frühstück|brötchen/i, 'Snack'],
  [/pasta|pizza|grill|wok|regio|global|bio\b|veggie|vegan|tipp des tages|bowl|ramen|aktion|spezial|campus salat|süß|menü|hauptgericht|curry|kochstudio|manufaktur|klassiker/i, 'Hauptgericht'],
];
function categorize(slotName, articleListIds = []) {
  for (const [re, cat] of CATEGORY_RULES) if (re.test(slotName || '')) return cat;
  // Fallback über die Artikellisten der Kasse: 64 = warme Speisen, 68 = Beilagen/Desserts
  if (articleListIds.includes(64)) return 'Hauptgericht';
  if (articleListIds.includes(68)) return 'Beilage';
  return 'Snack';
}

function cleanDescription(name, desc) {
  if (!desc) return '';
  const n = normPipes(name);
  let d = normPipes(desc);
  if (d === n) return '';
  if (d.startsWith(n + ' | ')) d = d.slice(n.length + 3);
  return d;
}

// Dauerartikel (z. B. Salatbar, Obstsalat über Jahre, Pommes frites einen Monat lang) sind lange gültig und tauchen an JEDEM Tag auf,
// auch an Wochenenden/Feiertagen. Hat ein Bistro an einem Tag nur solche Artikel, ist es geschlossen.
const PERMANENT_DAYS = 14; // Tagesgerichte gelten höchstens ~7 Tage
function isPermanent(detail) {
  const from = Date.parse(detail.validFrom);
  const until = Date.parse(detail.validUntil);
  if (isNaN(from) || isNaN(until)) return false;
  return until - from > PERMANENT_DAYS * 86400000;
}

async function loadRestaurant(r, date, allergens) {
  const entries = await upstream(
    `/DigitalSignage/v1/screen/${r.screenId}/article?restaurantId=${r.id}&date=${date}&withImages=false`
  );
  const items = (Array.isArray(entries) ? entries : []).filter(
    (e) => !e.isPageBreak && e.article && e.article.articleDetail && e.article.isRefund !== true
  );
  if (items.length === 0) return [];
  if (items.every((e) => isPermanent(e.article.articleDetail))) return []; // kein Tagesangebot -> geschlossen

  const externLevel = r.priceExternLevel || PRICE_EXTERN;
  const articleIds = [...new Set(items.map((e) => e.article_ID || e.article.id))];
  let prices = [];
  try {
    prices = await upstream(`/Articles/v1/price?restaurantId=${r.id}`, {
      method: 'POST',
      body: { priceLevel_IDs: [PRICE_INTERN, externLevel], article_IDs: articleIds, date: `${date}T00:00:00` },
    });
  } catch {
    // Preise fehlen dann einfach
  }
  const priceMap = new Map(); // article_ID -> { intern, extern }
  for (const p of prices || []) {
    if (typeof p.grossPrice !== 'number') continue;
    const e = priceMap.get(p.article_ID) || {};
    if (p.priceLevel_ID === PRICE_INTERN) e.intern = round2(p.grossPrice);
    if (p.priceLevel_ID === externLevel) e.extern = round2(p.grossPrice);
    priceMap.set(p.article_ID, e);
  }

  const seen = new Set();
  const dishes = [];
  for (const e of items) {
    const d = e.article.articleDetail;
    const key = `${r.id}:${d.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Düsseldorf: guestDescription ist das Gericht, d.name nur der Slot (Fallback, z. B. „Beilage klein“).
    const fromDesc = r.dishFromDescription ? (d.guestDescription || '').replace(/\s+/g, ' ').trim() : '';
    const name = fromDesc || (d.name || '').trim();
    const price = priceMap.get(e.article_ID || e.article.id) || {};
    const labels = [];
    const allergenList = [];
    for (const id of d.allergenIds || []) {
      const a = allergens.get(id);
      if (!a) continue;
      if (LABEL_IDS.has(id)) labels.push(a.name);
      else allergenList.push({ code: a.shortName, name: a.name });
    }
    if (d.hasImage) knownImages.add(key);
    const description = fromDesc ? '' : cleanDescription(name, d.guestDescription);
    const priceIntern = price.intern ?? null;
    const category = categorize(e.article.name, e.article.articleListIds);
    dishes.push({
      key,
      restaurantId: r.id,
      restaurantName: r.name,
      name,
      description,
      priceIntern,
      priceExtern: price.extern ?? null,
      category,
      labels,
      allergens: allergenList,
      slot: e.article.name, // nur intern, wird unten wieder entfernt
      image: d.hasImage ? `/api/image/${r.id}/${d.id}` : null,
      kcal: estimateKcal({ name, description, priceIntern, category, slot: e.article.name }), // Baukasten-Schätzung, keine Herstellerangabe
      protein: estimateProtein({ name, description, priceIntern, category, slot: e.article.name }), // Gramm, ebenfalls Schätzung
      fat: estimateFat({ name, description, priceIntern, category, slot: e.article.name }), // Gramm Fett, ebenfalls Schätzung
      ...classifyDiet({ name, description, labels, allergens: allergenList }), // diet + dietGuess
    });
  }
  if (r.dishFromDescription) {
    // Dasselbe Gericht in zwei Größen („Suppe klein“/„Suppe Groß“) bleibt getrennt, bekommt aber den Slot als Zusatz.
    const count = new Map();
    for (const x of dishes) count.set(x.name, (count.get(x.name) || 0) + 1);
    for (const x of dishes) if (count.get(x.name) > 1) x.name += ` (${x.slot.replace(/^suppe\s+/i, '')})`;
  }
  for (const x of dishes) delete x.slot;
  return dishes;
}

function getMenu(date, location) {
  const loc = LOCATIONS.find((l) => l.id === location);
  return cached(`menu:${loc.id}:${date}`, (menu) => (menu.errors.length ? PARTIAL_MENU_TTL : MENU_TTL), async () => {
    let allergens;
    try {
      allergens = await getAllergens();
    } catch {
      allergens = new Map();
    }
    const results = await Promise.all(
      loc.restaurants.map((r) =>
        loadRestaurant(r, date, allergens).then(
          (dishes) => ({ r, dishes }),
          (err) => ({ r, error: err.message || String(err) })
        )
      )
    );
    const errors = results.filter((x) => x.error).map((x) => ({ restaurantId: x.r.id, restaurantName: x.r.name, error: x.error }));
    const menu = {
      date,
      location: loc.id,
      restaurants: loc.restaurants.map(({ id, name, short }) => ({ id, name, short })),
      categories: CATEGORIES,
      dishes: results.flatMap((x) => x.dishes || []),
      errors,
    };
    if (errors.length === loc.restaurants.length) throw Object.assign(new Error('Alle Bistros nicht erreichbar'), { menu });
    return menu;
  });
}

function getImage(restaurantId, detailId) {
  return cached(`img:${restaurantId}:${detailId}`, IMAGE_TTL, async () => {
    const json = await upstream(
      `/DigitalSignage/v1/articleDetailImage?restaurantId=${restaurantId}&articleDetailId=${detailId}`
    );
    if (!json || !json.articleImage) return null;
    const buf = Buffer.from(json.articleImage, 'base64');
    let type = 'application/octet-stream';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) type = 'image/png';
    else if (buf[0] === 0xff && buf[1] === 0xd8) type = 'image/jpeg';
    return { buf, type };
  });
}

// ---------- HTTP ----------
// Echtes Kalenderdatum: Date.parse('2026-02-31') wäre gültig (3. März), deshalb Rundreise-Prüfung.
function isValidISODate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s);
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

// Nur Tage rund um heute: Speisepläne weit in Vergangenheit oder Zukunft gibt es nicht, und jede Anfrage würde den Upstream abfragen.
const MAX_DAYS_PAST = 31;
const MAX_DAYS_AHEAD = 62;
function isDateInWindow(s, now = Date.now()) {
  const days = (Date.parse(s) - now) / 86400000;
  return days >= -MAX_DAYS_PAST - 1 && days <= MAX_DAYS_AHEAD;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

async function serveStatic(res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return sendJson(res, 400, { error: 'ungültige URL' }); // z. B. "/%E0"
  }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return sendJson(res, 403, { error: 'forbidden' });
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const { pathname } = url;
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method not allowed' });

    if (pathname === '/api/menu') {
      const date = url.searchParams.get('date') || '';
      if (!isValidISODate(date)) {
        return sendJson(res, 400, { error: 'date muss YYYY-MM-DD sein' });
      }
      if (!isDateInWindow(date)) {
        return sendJson(res, 400, { error: `date muss zwischen ${MAX_DAYS_PAST} Tagen zurück und ${MAX_DAYS_AHEAD} Tagen voraus liegen` });
      }
      const location = url.searchParams.get('location') || DEFAULT_LOCATION;
      if (!LOCATION_IDS.has(location)) {
        return sendJson(res, 400, { error: `location muss einer von ${[...LOCATION_IDS].join(', ')} sein` });
      }
      try {
        return sendJson(res, 200, await getMenu(date, location));
      } catch (err) {
        console.error(`[menu] ${location} ${date}: ${err.message}`);
        return sendJson(res, 502, { error: 'Upstream nicht erreichbar', ...(err.menu ? { errors: err.menu.errors } : {}) });
      }
    }

    const m = pathname.match(/^\/api\/image\/([^/]+)\/([^/]+)$/);
    if (m) {
      const [, restaurantId, detailId] = m;
      if (!RESTAURANT_IDS.has(restaurantId) || !/^\d+$/.test(detailId)) {
        return sendJson(res, 400, { error: 'ungültige Parameter' });
      }
      if (!knownImages.has(`${restaurantId}:${detailId}`)) return sendJson(res, 404, { error: 'kein Bild' });
      let img = null;
      try {
        img = await getImage(restaurantId, detailId);
      } catch {
        img = null;
      }
      if (!img) return sendJson(res, 404, { error: 'kein Bild' });
      res.writeHead(200, {
        'Content-Type': img.type,
        'Content-Length': img.buf.length,
        'Cache-Control': 'public, max-age=86400',
      });
      return res.end(req.method === 'HEAD' ? undefined : img.buf);
    }

    if (pathname === '/config.json') return sendJson(res, 200, SUPABASE || {});
    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });
    return serveStatic(res, pathname);
  } catch (err) {
    console.error('[server]', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'internal error' });
    else res.end();
  }
});

server.listen(PORT, () => console.log(`Kantinen-Swipe läuft auf http://localhost:${PORT}`));
