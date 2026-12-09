import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';

// Nachgebaute API: answer(location, date) liefert [Status, Menü]
async function build(answer) {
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
        env: { ...process.env, BASE_URL: `http://127.0.0.1:${api.address().port}`, DIST: dist, IMG_CACHE: '', PUBLIC: '' },
      });
      p.on('exit', resolve);
    });
    const index = await readFile(path.join(dist, 'data', 'index.json'), 'utf8').then(JSON.parse, () => null);
    return { code, index };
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
