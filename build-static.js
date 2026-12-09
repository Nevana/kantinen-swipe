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
//   PUBLIC=1               öffentliche Variante: noindex für Suchmaschinen + robots.txt
//   DIST=pfad              Zielordner statt dist/ (für Tests)
// Beendet sich mit Fehler, wenn für Frankfurt (Standard-Standort) mehr Tage fehlschlagen als geladen werden
// (dann bleibt die alte Seite online). Ein Tag, an dem jedes Bistro einen Fehler meldet, zählt als fehlgeschlagen.
import { mkdir, readFile, writeFile, rm, copyFile, access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { LOCATIONS } from './locations.js';
import { SECURITY_HEADERS } from './headers.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = process.env.DIST ? path.resolve(process.env.DIST) : path.join(ROOT, 'dist');
const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const IMG_CACHE = process.env.IMG_CACHE ? path.resolve(process.env.IMG_CACHE) : null;
const PUBLIC = process.env.PUBLIC === '1';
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
const byLocation = {}; // Standort -> Tage mit Speiseplan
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
    if (!images.has(dish.image) && IMG_CACHE) {
      const [, , , rid, id] = dish.image.split('/');
      const name = `${rid.slice(0, 8).toLowerCase()}-${id}.small.jpg`;
      if (await exists(path.join(IMG_CACHE, name))) {
        await copyFile(path.join(IMG_CACHE, name), path.join(DIST, 'img', name));
        images.set(dish.image, `img/${name}`);
        fromCache++;
      }
    }
    if (!images.has(dish.image)) {
      downloaded++;
      const r = await fetch(BASE + dish.image, { signal: AbortSignal.timeout(FETCH_TIMEOUT) }).catch(() => ({ ok: false }));
      if (!r.ok) {
        images.set(dish.image, null);
      } else {
        const ext = (r.headers.get('content-type') || '').includes('png') ? 'png' : 'jpg';
        const [, , , rid, id] = dish.image.split('/'); // /api/image/<rid>/<id>
        const name = `img/${rid.slice(0, 8).toLowerCase()}-${id}`;
        const orig = path.join(DIST, `${name}.${ext}`);
        await writeFile(orig, Buffer.from(await r.arrayBuffer()));
        let rel = `${name}.${ext}`;
        if (hasConvert) {
          try {
            execFileSync('convert', [orig, '-background', 'white', '-flatten', '-resize', '800x800>', '-strip', '-quality', '78', path.join(DIST, `${name}.small.jpg`)]);
            await rm(orig);
            rel = `${name}.small.jpg`;
            if (IMG_CACHE) await copyFile(path.join(DIST, rel), path.join(IMG_CACHE, path.basename(rel)));
          } catch (err) {
            console.warn(`Verkleinern fehlgeschlagen (${rel}): ${err.message}`);
          }
        }
        images.set(dish.image, rel);
      }
    }
    dish.image = images.get(dish.image);
  }
  await writeFile(path.join(DIST, 'data', `menu-${loc.id}-${date}.json`), JSON.stringify(menu));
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
await writeFile(path.join(DIST, 'data', 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), dates, locations: byLocation, unavailable: failed }));

let html = (await readFile(path.join(ROOT, 'public', 'index.html'), 'utf8')).replace('<html lang="de">', '<html lang="de" data-mode="static">');
if (PUBLIC) {
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">');
  await writeFile(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}
await writeFile(path.join(DIST, 'index.html'), html);
await writeFile(path.join(DIST, '_headers'), `/*\n${Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`);
for (const f of ['app.js', 'nearby.js', 'pull-refresh.js', 'styles.css', 'theme-init.js', 'favicon.svg', 'manifest.webmanifest']) await writeFile(path.join(DIST, f), await readFile(path.join(ROOT, 'public', f)));
// App-Icons (Homescreen, Browser-Tab)
await mkdir(path.join(DIST, 'icons'), { recursive: true });
for (const f of await readdir(path.join(ROOT, 'public', 'icons'))) await copyFile(path.join(ROOT, 'public', 'icons', f), path.join(DIST, 'icons', f));
console.log(`Fertig: ${LOCATIONS.map((l) => `${l.id} ${byLocation[l.id].length} Tage`).join(', ')}, ${[...images.values()].filter(Boolean).length} Bilder (${downloaded} geladen, ${fromCache} aus Cache) -> dist/`);
