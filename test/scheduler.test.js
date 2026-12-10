import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { dispatch, imZeitfenster } from '../scheduler/worker.js';

const env = { GITHUB_TOKEN: 'geheim123', GITHUB_REPO: 'nevana/kantinen-swipe', WORKFLOW_FILE: 'update.yml', BRANCH: 'main' };

function mockFetch(status, body = '') {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init }); return new Response(body || null, { status }); };
  fn.calls = calls;
  return fn;
}

test('Dispatch: richtige URL, Methode, Header und Body', async () => {
  const f = mockFetch(204);
  await dispatch(env, f);
  const { url, init } = f.calls[0];
  assert.equal(url, 'https://api.github.com/repos/nevana/kantinen-swipe/actions/workflows/update.yml/dispatches');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer geheim123');
  assert.ok(init.headers['User-Agent']);
  assert.deepEqual(JSON.parse(init.body), { ref: 'main' });
});

test('Dispatch: Fehlerstatus wirft, Token steht nicht in der Meldung', async () => {
  const f = mockFetch(401, '{"message":"Bad credentials geheim123"}');
  await assert.rejects(() => dispatch(env, f), (e) => {
    assert.match(e.message, /401/);
    assert.ok(!e.message.includes('geheim123'));
    return true;
  });
});

test('Dispatch: fehlendes Secret oder fehlende Konfiguration wirft, ohne zu senden', async () => {
  const f = mockFetch(204);
  await assert.rejects(() => dispatch({ ...env, GITHUB_TOKEN: undefined }, f), /GITHUB_TOKEN/);
  await assert.rejects(() => dispatch({ ...env, BRANCH: '' }, f), /BRANCH/);
  assert.equal(f.calls.length, 0);
});

test('Worker hat nur einen scheduled-Handler (keine öffentliche Oberfläche)', () => {
  assert.equal(typeof worker.scheduled, 'function');
  assert.equal(worker.fetch, undefined);
});

test('Zeitfenster: Berlin Mo–Fr 9:00–11:59, Winter und Sommer', () => {
  const t = (iso) => imZeitfenster(new Date(iso));
  // Winter (UTC+1): Do 10.12.2026
  assert.equal(t('2026-12-10T07:52:00Z'), false); // 8:52 Berlin
  assert.equal(t('2026-12-10T08:07:00Z'), true);  // 9:07
  assert.equal(t('2026-12-10T10:52:00Z'), true);  // 11:52
  assert.equal(t('2026-12-10T11:07:00Z'), false); // 12:07
  // Sommer (UTC+2): Do 9.7.2026
  assert.equal(t('2026-07-09T06:52:00Z'), false); // 8:52
  assert.equal(t('2026-07-09T07:07:00Z'), true);  // 9:07
  assert.equal(t('2026-07-09T09:52:00Z'), true);  // 11:52
  assert.equal(t('2026-07-09T10:07:00Z'), false); // 12:07
  // Wochenende
  assert.equal(t('2026-12-12T09:07:00Z'), false); // Samstag
});

test('scheduled: außerhalb des Fensters kein Aufruf, innerhalb einer', async () => {
  const echt = globalThis.fetch;
  const f = mockFetch(204);
  globalThis.fetch = f;
  try {
    await worker.scheduled({ scheduledTime: Date.parse('2026-12-10T07:07:00Z') }, env);
    assert.equal(f.calls.length, 0);
    await worker.scheduled({ scheduledTime: Date.parse('2026-12-10T09:07:00Z') }, env);
    assert.equal(f.calls.length, 1);
  } finally { globalThis.fetch = echt; }
});
