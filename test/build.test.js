import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';

// Nachgebaute API: answer(location, date) liefert [Status, Menü]
async function build(answer, extraEnv = {}) {
  let day = 0;
  const api = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const loc = u.searchParams.get('location');
    const [status, body] = answer(loc, loc === 'ffm' ? day++ : 0);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  const dist = await mkdtemp(path.join(tmpdir(), 'swipe-dist-'));
  try {
    const code = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['build-static.js'], {
        cwd: ROOT, stdio: 'ignore',
        env: { ...process.env, BASE_URL: `http://127.0.0.1:${api.address().port}`, DIST: dist, IMG_CACHE: '', PUBLIC: '', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', ...extraEnv },
      });
      p.on('exit', resolve);
    });
    const index = await readFile(path.join(dist, 'data', 'index.json'), 'utf8').then(JSON.parse, () => null);
    const config = await readFile(path.join(dist, 'config.json'), 'utf8').then(JSON.parse, () => null);
    const headers = await readFile(path.join(dist, '_headers'), 'utf8').catch(() => '');
    const stats = await readFile(path.join(dist, 'stats.html'), 'utf8').catch(() => null);
    return { code, index, config, headers, stats };
  } finally {
    api.close();
    await rm(dist, { recursive: true, force: true });
  }
}

const ok = [200, { dishes: [{ name: 'Schnitzel', image: null }], errors: [] }];
const empty = [200, { dishes: [], errors: [] }];
const allFailed = [200, { dishes: [], errors: [{ restaurantName: 'Frankfurt Pavillon' }] }];

test('Build: läuft durch, wenn Frankfurt Daten hat', async () => {
  const { code, index } = await build((loc) => (loc === 'ffm' ? ok : empty));
  assert.equal(code, 0);
  assert.equal(index.locations.ffm.length, 10);
});

test('Build: Statistik nur mit SUPABASE_*-Variablen (config.json und connect-src)', async () => {
  const ohne = await build((loc) => (loc === 'ffm' ? ok : empty));
  assert.deepEqual(ohne.config, {});
  assert.doesNotMatch(ohne.headers, /connect-src/);
  assert.ok(ohne.stats, 'stats.html fehlt');
  const mit = await build((loc) => (loc === 'ffm' ? ok : empty), { SUPABASE_URL: 'https://abc.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' });
  assert.equal(mit.code, 0);
  assert.deepEqual(mit.config, { url: 'https://abc.supabase.co', key: 'sb_publishable_test' });
  assert.match(mit.headers, /connect-src 'self' https:\/\/abc\.supabase\.co;/);
  // Ein geheimer Schlüssel darf nie ausgeliefert werden: Build bricht ab
  const geheim = await build((loc) => (loc === 'ffm' ? ok : empty), { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_xyz' });
  assert.notEqual(geheim.code, 0);
  assert.equal(geheim.config, null);
});

test('Build: bricht ab, wenn die API für Frankfurt gestört ist (alte Seite bleibt online)', async () => {
  // Ausfall vom 9.12.2026: neun Tage HTTP 502, ein Tag mit Fehlern bei allen Bistros
  const outage = (loc, i) => (loc !== 'ffm' ? empty : i < 9 ? [502, { error: 'Upstream nicht erreichbar' }] : allFailed);
  assert.equal((await build(outage)).code, 1);
  // Mehrheit der Tage kaputt, ein Tag geladen: auch kein Deploy
  assert.equal((await build((loc, i) => (loc !== 'ffm' ? empty : i === 0 ? ok : [502, {}]))).code, 1);
});

test('Build: einzelne gestörte Tage verhindern den Deploy nicht', async () => {
  const { code, index } = await build((loc, i) => (loc !== 'ffm' ? empty : i < 2 ? allFailed : ok));
  assert.equal(code, 0);
  assert.equal(index.locations.ffm.length, 8); // Tage mit Fehlern bei allen Bistros fehlen statt leer zu sein
  assert.equal(index.unavailable.ffm.length, 2); // die App sagt an diesen Tagen „Der Server der Kantine antwortet nicht“
  assert.deepEqual(index.unavailable.dus, []);
});

// ---------- Bilder-Cache (IMG_CACHE) ----------
// Die Kantine tauscht Fotos unter derselben ID aus (z. B. „Curry-Linsen-Bowl“, Dezember 2026); der Cache darf sie nicht ewig festhalten.
let hasConvert = true;
try { execFileSync('convert', ['-version'], { stdio: 'ignore' }); } catch { hasConvert = false; }
const RID = 'DE3B1998-C11A-47BF-9FFB-5BA5329DB44C';
const png = (color) => execFileSync('convert', ['-size', '4x4', `xc:${color}`, 'png:-']);
const meanRed = (file) => Number(execFileSync('convert', [file, '-format', '%[fx:mean.r]', 'info:']).toString());

// ids: Bild-IDs am ersten Frankfurter Tag; image(id) -> [Status, Buffer]
async function buildWithCache(cacheDir, ids, image) {
  const requested = [];
  const api = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/image\/[^/]+\/(\d+)$/);
    if (m) {
      requested.push(m[1]);
      const [status, buf] = image(m[1]);
      return res.writeHead(status, { 'content-type': 'image/png' }).end(buf);
    }
    const dishes = u.searchParams.get('location') === 'ffm' ? ids.map((id) => ({ name: `Gericht ${id}`, image: `/api/image/${RID}/${id}` })) : [];
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ dishes, errors: [] }));
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  const dist = await mkdtemp(path.join(tmpdir(), 'swipe-dist-'));
  try {
    const code = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['build-static.js'], {
        cwd: ROOT, stdio: 'ignore',
        env: { ...process.env, BASE_URL: `http://127.0.0.1:${api.address().port}`, DIST: dist, IMG_CACHE: cacheDir, PUBLIC: '' },
      });
      p.on('exit', resolve);
    });
    const menu = JSON.parse(await readFile(path.join(dist, 'data', `menu-ffm-${(await readdir(path.join(dist, 'data'))).find((f) => f.startsWith('menu-ffm-')).slice(9)}`), 'utf8'));
    const red = {};
    for (const d of menu.dishes) if (d.image) red[d.image.match(/-(\d+)\.small\.jpg$/)[1]] = meanRed(path.join(dist, d.image));
    return { code, requested, red, dishes: menu.dishes };
  } finally {
    api.close();
    await rm(dist, { recursive: true, force: true });
  }
}

async function seedCache(entries) {
  const dir = await mkdtemp(path.join(tmpdir(), 'swipe-imgcache-'));
  const manifest = {};
  for (const [id, color, fetched] of entries) {
    const name = `${RID.slice(0, 8).toLowerCase()}-${id}.small.jpg`;
    await writeFile(path.join(dir, name), execFileSync('convert', ['-size', '4x4', `xc:${color}`, 'jpg:-']));
    if (fetched) manifest[name] = fetched;
  }
  await writeFile(path.join(dir, 'fetched.json'), JSON.stringify(manifest));
  return dir;
}

const recently = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();
const twoDaysAgo = () => new Date(Date.now() - 2 * 86400000).toISOString();

test('Bilder-Cache: frisches Bild kommt aus dem Cache, ohne die API zu fragen', { skip: !hasConvert && 'ImageMagick fehlt' }, async () => {
  const dir = await seedCache([['1', 'red', recently()]]);
  try {
    const { code, requested, red } = await buildWithCache(dir, ['1'], () => [200, png('blue')]);
    assert.equal(code, 0);
    assert.deepEqual(requested, []);
    assert.ok(red['1'] > 0.9, 'rotes Bild aus dem Cache');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Bilder-Cache: ausgetauschtes Foto wird nach einem Tag neu geladen', { skip: !hasConvert && 'ImageMagick fehlt' }, async () => {
  const dir = await seedCache([['1', 'red', twoDaysAgo()], ['2', 'red', null]]); // 2: alter Cache ohne Eintrag
  try {
    const { code, requested, red } = await buildWithCache(dir, ['1', '2'], () => [200, png('blue')]);
    assert.equal(code, 0);
    assert.deepEqual(requested.sort(), ['1', '2']);
    assert.ok(red['1'] < 0.1 && red['2'] < 0.1, 'neues blaues Bild statt des alten roten');
    assert.ok(meanRed(path.join(dir, `${RID.slice(0, 8).toLowerCase()}-1.small.jpg`)) < 0.1, 'Cache enthält das neue Bild');
    const manifest = JSON.parse(await readFile(path.join(dir, 'fetched.json'), 'utf8'));
    assert.ok(Date.now() - Date.parse(manifest[`${RID.slice(0, 8).toLowerCase()}-1.small.jpg`]) < 60000);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Bilder-Cache: pro Lauf höchstens 15 Bilder auffrischen', { skip: !hasConvert && 'ImageMagick fehlt' }, async () => {
  const ids = Array.from({ length: 20 }, (_, i) => String(i + 1));
  const dir = await seedCache(ids.map((id) => [id, 'red', twoDaysAgo()]));
  try {
    const { code, requested, red } = await buildWithCache(dir, ids, () => [200, png('blue')]);
    assert.equal(code, 0);
    assert.equal(requested.length, 15);
    assert.equal(Object.keys(red).length, 20, 'alle Gerichte behalten ein Bild');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Bilder-Cache: scheitert das Neuladen, bleibt das alte Bild', { skip: !hasConvert && 'ImageMagick fehlt' }, async () => {
  const dir = await seedCache([['1', 'red', twoDaysAgo()]]);
  try {
    const { code, requested, red } = await buildWithCache(dir, ['1', '2'], () => [502, Buffer.from('{}')]);
    assert.equal(code, 0);
    assert.deepEqual(requested.sort(), ['1', '2']);
    assert.ok(red['1'] > 0.9, 'altes rotes Bild statt keinem');
    assert.equal(red['2'], undefined, 'neues Gericht ohne Bild, wenn der Abruf scheitert');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
