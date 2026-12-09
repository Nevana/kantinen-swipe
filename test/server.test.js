import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.stop());

const get = (p, init) => fetch(srv.base + p, init);

test('Startseite und Assets werden ausgeliefert', async () => {
  for (const [p, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/styles.css', 'text/css'], ['/favicon.svg', 'image/svg+xml']]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.ok(r.headers.get('content-type').startsWith(type), p);
  }
});

test('Pfad außerhalb von public/ ist gesperrt', async () => {
  const r = await get('/..%2Fserver.js');
  assert.ok([403, 404].includes(r.status));
  const body = await r.text();
  assert.ok(!body.includes('createServer'));
});

test('kaputte URL-Kodierung gibt 400 statt Absturz', async () => {
  assert.equal((await get('/%E0')).status, 400);
});

test('/api/menu validiert das Datum', async () => {
  for (const d of ['', 'abc', '2026-13-01', '2026-02-30', '2026-1-1']) {
    const r = await get('/api/menu?date=' + encodeURIComponent(d));
    assert.equal(r.status, 400, `date=${d}`);
  }
});

test('/api/image nur für bekannte Bistros und numerische IDs', async () => {
  assert.equal((await get('/api/image/EVIL/1')).status, 400);
  assert.equal((await get('/api/image/97F044E4-1472-4868-BB7A-8C7E832998BF/abc')).status, 400);
});

test('nur GET und HEAD', async () => {
  assert.equal((await get('/', { method: 'POST' })).status, 405);
});

test('unbekannte API-Pfade geben JSON-404', async () => {
  const r = await get('/api/gibt-es-nicht');
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'not found' });
});

test('Antworten tragen Sicherheits-Header', async () => {
  for (const p of ['/', '/api/gibt-es-nicht']) {
    const r = await get(p);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer', p);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/, p);
  }
});

test('/api/menu lehnt Tage weit außerhalb des Fensters ab', async () => {
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  for (const d of ['2000-01-03', '2999-12-31', day(-40), day(70)]) {
    const r = await get('/api/menu?date=' + d);
    assert.equal(r.status, 400, `date=${d}`);
  }
});

test('/api/image liefert nur Bilder zu Gerichten aus dem Menü', async () => {
  const r = await get('/api/image/97F044E4-1472-4868-BB7A-8C7E832998BF/123456');
  assert.equal(r.status, 404);
});
