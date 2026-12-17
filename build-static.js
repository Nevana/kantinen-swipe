// Erzeugt eine statische Snapshot-Version der App in dist/ (zum Hosten ohne eigenen Server,
// z. B. als privates Claude-Artifact). Braucht einen laufenden server.js.
//
//   npm start &            # Server starten
//   node build-static.js   # -> dist/
//
// Holt die Menüs für Mo–Fr dieser und der nächsten Woche, lädt alle Bilder herunter und schreibt:
//   dist/_headers (Sicherheits-Header für Cloudflare Pages), dist/index.html, app.js, styles.css, theme-init.js, favicon.svg, manifest.webmanifest, icons/
//   (index.html mit data-mode="static")
//   dist/data/index.json                  { generatedAt, dates: [...], locations: { ffm: [...], dus: [...] }, unavailable: { ffm: [...] } }
//                                         (unavailable: Tage, an denen die API nicht geantwortet hat)
//   dist/data/menu-<standort>-YYYY-MM-DD.json   wie /api/menu?location=<standort>, image -> relativer Pfad img/…
//   dist/img/<restaurant>-<detailId>.jpg|png
//
// Umgebungsvariablen:
//   IMG_CACHE=.cache/img   fertig verkleinerte Bilder hier zwischenspeichern; spätere Läufe laden nur neue Bilder
//                          und frischen ältere als 24 h nach (höchstens 15 pro Lauf, Liste in fetched.json)
//   PUBLIC=1               öffentliche Variante: noindex für Suchmaschinen + robots.txt
//   OPENROUTER_API_KEY, OPENROUTER_MODEL   optional: Gerichte ohne Baukasten-Schätzung per KI ergänzen (llm-nutrition.js,
//                          Modell-ID mit :free), Ergebnisse in NUTRITION_CACHE (Standard .cache/nutrition.json)
//   KI_SCHWELLE=10         Abweichung in Prozent (kcal), ab der der KI-Wert den Baukasten ersetzt; „aus“ = nie (Standard 10)
//   DIST=pfad              Zielordner statt dist/ (für Tests)
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY   optional: anonyme Statistik (supabase/schema.sql); schreibt dist/config.json
//                          und erlaubt die Supabase-Adresse in der CSP (connect-src). Ohne beide bleibt die Statistik aus.
//   STATS_RUN=pfad         optional: Kennzahlen der KI-Gegenprobe als JSON hierhin (für nutrition_runs in Supabase, siehe update.yml)
// Beendet sich mit Fehler, wenn für Frankfurt (Standard-Standort) mehr Tage fehlschlagen als geladen werden
// (dann bleibt die alte Seite online). Ein Tag, an dem jedes Bistro einen Fehler meldet, zählt als fehlgeschlagen.
import { mkdir, readFile, writeFile, rm, copyFile, access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { LOCATIONS } from './locations.js';
import { SECURITY_HEADERS, securityHeaders, supabaseConfig } from './headers.js';
import { enrichWithLlm, vergleicheMitLlm, formatVergleich, ersetzeBeiAbweichung, leseSchwelle } from './llm-nutrition.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = process.env.DIST ? path.resolve(process.env.DIST) : path.join(ROOT, 'dist');
const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const IMG_CACHE = process.env.IMG_CACHE ? path.resolve(process.env.IMG_CACHE) : null;
const PUBLIC = process.env.PUBLIC === '1';
const SUPABASE = supabaseConfig(); // wirft bei einem geheimen Schlüssel, bevor etwas gebaut wird
const FETCH_TIMEOUT = 30000; // ms, damit ein hängender Server den Lauf nicht bis zum Workflow-Timeout blockiert
const exists = (f) => access(f).then(() => true, () => false);

function todayBerlin() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
function weekdays() {
  const today = todayBerlin();
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const monday = addDays(today, -((dow + 6) % 7));
  const out = [];
  for (let w = 0; w < 2; w++) for (let i = 0; i < 5; i++) out.push(addDays(monday, w * 7 + i));
  return out;
}

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, 'data'), { recursive: true });
await mkdir(path.join(DIST, 'img'), { recursive: true });
if (IMG_CACHE) await mkdir(IMG_CACHE, { recursive: true });

// Optional: Bilder mit ImageMagick auf 800 px Breite / JPEG verkleinern (Originale sind oft ~1 MB PNG).
let hasConvert = false;
try {
  execFileSync('convert', ['-version'], { stdio: 'ignore' });
  hasConvert = true;
} catch {
  console.warn('ImageMagick (convert) nicht gefunden – Bilder bleiben in Originalgröße.');
}

const images = new Map(); // server-URL -> relativer Pfad
let fromCache = 0;
let downloaded = 0;
let refreshed = 0;

// Die Kantine tauscht Fotos manchmal unter derselben ID aus, die API meldet das nicht. Deshalb gilt ein Bild im Cache
// nur IMG_MAX_AGE lang als aktuell; danach wird es neu geladen, pro Lauf aber höchstens IMG_REFRESH_PER_RUN Bilder
// (die übrigen kommen weiter aus dem Cache), damit die API nicht bei jedem Lauf alle Bilder liefern muss.
const IMG_MAX_AGE = 24 * 60 * 60 * 1000;
const IMG_REFRESH_PER_RUN = 15;
const MANIFEST = IMG_CACHE ? path.join(IMG_CACHE, 'fetched.json') : null; // Dateiname -> Zeitpunkt des Ladens (ISO)
const fetchedAt = MANIFEST ? await readFile(MANIFEST, 'utf8').then(JSON.parse, () => ({})) : {};

// /api/image/<rid>/<id> -> relativer Pfad in dist/ oder null (kein Bild)
async function loadImage(url) {
  const [, , , rid, id] = url.split('/');
  const name = `img/${rid.slice(0, 8).toLowerCase()}-${id}`;
  const cachedFile = IMG_CACHE ? path.join(IMG_CACHE, path.basename(`${name}.small.jpg`)) : null;
  const inCache = cachedFile ? await exists(cachedFile) : false;
  const useCache = async () => {
    await copyFile(cachedFile, path.join(DIST, `${name}.small.jpg`));
    fromCache++;
    return `${name}.small.jpg`;
  };
  if (inCache) {
    const age = Date.now() - Date.parse(fetchedAt[path.basename(cachedFile)] || 0); // ohne Eintrag (alter Cache): veraltet
    if (age < IMG_MAX_AGE || refreshed >= IMG_REFRESH_PER_RUN) return useCache();
    refreshed++;
  }
  downloaded++;
  const r = await fetch(BASE + url, { signal: AbortSignal.timeout(FETCH_TIMEOUT) }).catch(() => ({ ok: false }));
  if (!r.ok) return inCache ? useCache() : null; // Neuladen gescheitert: altes Bild ist besser als keins
  const ext = (r.headers.get('content-type') || '').includes('png') ? 'png' : 'jpg';
  const orig = path.join(DIST, `${name}.${ext}`);
  await writeFile(orig, Buffer.from(await r.arrayBuffer()));
  if (!hasConvert) return `${name}.${ext}`;
  try {
    execFileSync('convert', [orig, '-background', 'white', '-flatten', '-resize', '800x800>', '-strip', '-quality', '78', path.join(DIST, `${name}.small.jpg`)]);
  } catch (err) {
    console.warn(`Verkleinern fehlgeschlagen (${name}.${ext}): ${err.message}`);
    return `${name}.${ext}`;
  }
  await rm(orig);
  if (IMG_CACHE) {
    await copyFile(path.join(DIST, `${name}.small.jpg`), cachedFile);
    fetchedAt[path.basename(cachedFile)] = new Date().toISOString();
  }
  return `${name}.small.jpg`;
}

const byLocation = {}; // Standort -> Tage mit Speiseplan
const loaded = []; // Menüs, die nach der KI-Ergänzung geschrieben werden
const failed = {}; // Standort -> Tage, an denen die API nicht geantwortet hat (die App sagt das dann statt „keine Gerichte“)
for (const loc of LOCATIONS) { byLocation[loc.id] = []; failed[loc.id] = []; }
for (const loc of LOCATIONS) for (const date of weekdays()) {
  const res = await fetch(`${BASE}/api/menu?date=${date}&location=${loc.id}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT) }).catch((err) => ({ ok: false, status: err.cause?.code || err.message }));
  if (!res.ok) {
    console.warn(`${loc.id} ${date}: ${typeof res.status === 'number' ? 'HTTP ' : ''}${res.status}, übersprungen`);
    failed[loc.id].push(date);
    continue;
  }
  const menu = await res.json().catch(() => null);
  if (!menu || !Array.isArray(menu.dishes)) {
    console.warn(`${loc.id} ${date}: ungültige Antwort, übersprungen`);
    failed[loc.id].push(date);
    continue;
  }
  if (menu.errors?.length) console.warn(`${loc.id} ${date}: Fehler bei ${menu.errors.map((e) => e.restaurantName).join(', ')}`);
  // Alle Bistros ausgefallen: kein leerer Tag, sondern fehlgeschlagen (die API war nicht erreichbar)
  if (menu.errors?.length && menu.dishes.length === 0) {
    console.warn(`${loc.id} ${date}: keine Gerichte wegen Fehlern, übersprungen`);
    failed[loc.id].push(date);
    continue;
  }
  for (const dish of menu.dishes) {
    if (!dish.image) continue;
    if (!images.has(dish.image)) images.set(dish.image, await loadImage(dish.image));
    dish.image = images.get(dish.image);
  }
  loaded.push({ loc, date, menu });
  byLocation[loc.id].push(date);
  console.log(`${loc.id} ${date}: ${menu.dishes.length} Gerichte`);
}
const dates = [...new Set(Object.values(byLocation).flat())].sort();
// Frankfurt ist der Standard-Standort: ohne dessen Daten wäre die Seite für die meisten leer, also kein Deploy.
// Auch bei mehr Fehlern als geladenen Tagen nicht: dann ist die API gestört und die alte Seite vollständiger.
const main = LOCATIONS[0].id;
if (byLocation[main].length === 0 || failed[main].length > byLocation[main].length) {
  console.error(`${main}: ${byLocation[main].length} Tage geladen, ${failed[main].length} fehlgeschlagen – Abbruch, damit die bestehende Seite nicht durch eine leere ersetzt wird.`);
  process.exit(1);
}
// KI-Nährwerte für Gerichte ohne Baukasten-Schätzung: eine gebündelte Anfrage über alle Tage, Fehler stoppen den Build nicht.
const NUTRITION_CACHE = path.resolve(process.env.NUTRITION_CACHE || path.join(ROOT, '.cache', 'nutrition.json'));
const nutrition = await readFile(NUTRITION_CACHE, 'utf8').then(JSON.parse, () => ({}));
const llm = await enrichWithLlm(loaded.flatMap((x) => x.menu.dishes), nutrition, { apiKey: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL });
// Gegenprobe (nur Log): KI-Schätzung auch für bekannte Gerichte, zum Verbessern von TERMS. Aus mit KI_VERGLEICH=0; wird übersprungen,
// wenn die KI eben gescheitert ist (schont das Tageslimit).
const vergleich = process.env.KI_VERGLEICH === '0' || llm.skipped
  ? { requests: 0, rows: [] }
  : await vergleicheMitLlm(loaded.flatMap((x) => x.menu.dishes), nutrition, { apiKey: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL });
if (llm.requests || vergleich.requests) {
  await mkdir(path.dirname(NUTRITION_CACHE), { recursive: true });
  await writeFile(NUTRITION_CACHE, JSON.stringify(nutrition));
}
if (vergleich.rows.length) console.log(formatVergleich(vergleich.rows).join('\n'));
// Starke Abweichung: dem KI-Wert vertrauen (Schwelle in Prozent über KI_SCHWELLE, „aus“ schaltet es ab). Nutzt den Cache der Gegenprobe.
const ersetzt = ersetzeBeiAbweichung(loaded.flatMap((x) => x.menu.dishes), nutrition, leseSchwelle(process.env.KI_SCHWELLE));
if (ersetzt.length) console.log(`KI ersetzt Baukasten bei ${ersetzt.length} Gerichten (Abweichung über ${leseSchwelle(process.env.KI_SCHWELLE)} %):\n${[...new Map(ersetzt.map((r) => [r.name, r])).values()].map((r) => `  ${r.name.slice(0, 60)} | ${r.von} -> ${r.zu} (${r.prozent} %)`).join('\n')}`);
if (process.env.STATS_RUN) {
  // Kennzahlen für den Verlauf auf der Statistikseite (nutrition_runs); hochgeladen wird in einem eigenen Workflow-Schritt.
  const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
  const abw = (f) => median(vergleich.rows.filter((r) => r.baukasten[f]).map((r) => Math.round(Math.abs((r.ki[f] - r.baukasten[f]) / r.baukasten[f]) * 100)));
  const dishes = new Set(loaded.flatMap((x) => x.menu.dishes.map((d) => d.name))).size;
  await writeFile(process.env.STATS_RUN, JSON.stringify({
    dishes, compared: vergleich.rows.length, median_kcal: abw('kcal'), median_protein: abw('protein'), median_fat: abw('fat'),
    replaced: new Set(ersetzt.map((r) => r.name)).size, threshold: leseSchwelle(process.env.KI_SCHWELLE),
  }));
}
console.log(`KI-Nährwerte: ${llm.filled} Gerichte ergänzt, ${llm.requests} Anfragen${llm.skipped ? ` (${llm.skipped})` : ''}, Gegenprobe ${vergleich.requests} Anfragen`);
for (const { loc, date, menu } of loaded) await writeFile(path.join(DIST, 'data', `menu-${loc.id}-${date}.json`), JSON.stringify(menu));
if (MANIFEST) await writeFile(MANIFEST, JSON.stringify(fetchedAt));
await writeFile(path.join(DIST, 'data', 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), dates, locations: byLocation, unavailable: failed }));

let html = (await readFile(path.join(ROOT, 'public', 'index.html'), 'utf8')).replace('<html lang="de">', '<html lang="de" data-mode="static">');
if (PUBLIC) {
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">');
  await writeFile(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}
await writeFile(path.join(DIST, 'index.html'), html);
// SECURITY_HEADERS plus Supabase in connect-src, falls die Statistik eingerichtet ist
const headers = SUPABASE ? securityHeaders(SUPABASE.url) : SECURITY_HEADERS;
await writeFile(path.join(DIST, '_headers'), `/*\n${Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`);
await writeFile(path.join(DIST, 'config.json'), JSON.stringify(SUPABASE || {})); // {} = Statistik aus
let statsHtml = await readFile(path.join(ROOT, 'public', 'stats.html'), 'utf8');
if (PUBLIC) statsHtml = statsHtml.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">');
await writeFile(path.join(DIST, 'stats.html'), statsHtml);
for (const f of ['app.js', 'nearby.js', 'pull-refresh.js', 'game.js', 'supa.js', 'stats-page.js', 'styles.css', 'theme-init.js', 'favicon.svg', 'manifest.webmanifest']) await writeFile(path.join(DIST, f), await readFile(path.join(ROOT, 'public', f)));
// App-Icons (Homescreen, Browser-Tab)
await mkdir(path.join(DIST, 'icons'), { recursive: true });
for (const f of await readdir(path.join(ROOT, 'public', 'icons'))) await copyFile(path.join(ROOT, 'public', 'icons', f), path.join(DIST, 'icons', f));
console.log(`Fertig: ${LOCATIONS.map((l) => `${l.id} ${byLocation[l.id].length} Tage`).join(', ')}, ${[...images.values()].filter(Boolean).length} Bilder (${downloaded} geladen, davon ${refreshed} aufgefrischt, ${fromCache} aus Cache) -> dist/`);
