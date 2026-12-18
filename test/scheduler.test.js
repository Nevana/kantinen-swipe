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

// --- Wächter ---
import { pruefeAktualitaet, pruefeWorkerStarts, sendeMail, waechter, waechterZeit, WAECHTER_CRON } from '../scheduler/worker.js';
import { readFile } from 'node:fs/promises';

const wEnv = { ...env, SITE_URL: 'https://seite.example', MAIL_TO: 'ich@example.org' };
const jetzt = new Date('2026-12-10T11:30:00Z'); // Do 12:30 Berlin
const seite = (generatedAt, status = 200) => async () => new Response(JSON.stringify({ generatedAt }), { status });

test('Wächter: Build von heute ist in Ordnung, gestern oder kaputt ist ein Problem', async () => {
  assert.equal(await pruefeAktualitaet(wEnv, jetzt, seite('2026-12-10T09:52:00Z')), null);
  assert.match(await pruefeAktualitaet(wEnv, jetzt, seite('2026-12-09T10:52:00Z')), /noch nicht gebaut/);
  assert.match(await pruefeAktualitaet(wEnv, jetzt, seite('kaputt')), /generatedAt/);
  assert.match(await pruefeAktualitaet(wEnv, jetzt, seite('x', 503)), /503/);
  assert.match(await pruefeAktualitaet(wEnv, jetzt, async () => { throw new Error('offline'); }), /nicht erreichbar/);
});

test('Wächter: Tageswechsel in Berliner Zeit, nicht UTC', async () => {
  // 23:30 UTC am 9.12. ist 0:30 Berlin am 10.12.: zählt schon als heute
  assert.equal(await pruefeAktualitaet(wEnv, jetzt, seite('2026-12-09T23:30:00Z')), null);
});

// GitHub-Antwort mit workflow_dispatch-Läufen
const gh = (runs, status = 200) => async () => new Response(JSON.stringify({ workflow_runs: runs }), { status });
const lauf = (created_at, conclusion = 'success', status = 'completed') => ({ created_at, status, conclusion });
// Seite und GitHub über eine fetch-Funktion, je nach URL
const beide = (seiteFn, ghFn) => async (url, init) => (String(url).startsWith('https://api.github.com/') ? ghFn : seiteFn)(url, init);

test('Wächter: Worker-Starts von heute sind in Ordnung, keine oder nur gescheiterte nicht', async () => {
  let gefragt;
  const ok = async (url, init) => { gefragt = { url, init }; return gh([lauf('2026-12-10T08:07:00Z')])(); };
  assert.equal(await pruefeWorkerStarts(wEnv, jetzt, ok), null);
  assert.match(gefragt.url, /^https:\/\/api\.github\.com\/repos\/nevana\/kantinen-swipe\/actions\/workflows\/update\.yml\/runs\?event=workflow_dispatch&created=%3E%3D2026-12-08/);
  assert.equal(gefragt.init.headers.Authorization, 'Bearer geheim123');
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, gh([])), /keinen Build gestartet/);
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, gh([lauf('2026-12-09T10:52:00Z')])), /keinen Build gestartet/); // gestern
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, gh([lauf('2026-12-10T08:07:00Z', 'failure'), lauf('2026-12-10T08:22:00Z', 'failure')])), /Alle 2 .* fehlgeschlagen/);
  assert.equal(await pruefeWorkerStarts(wEnv, jetzt, gh([lauf('2026-12-10T08:07:00Z', 'failure'), lauf('2026-12-10T08:22:00Z')])), null);
  assert.equal(await pruefeWorkerStarts(wEnv, jetzt, gh([lauf('2026-12-10T11:22:00Z', null, 'in_progress')])), null);
});

test('Wächter: abgelaufener Token, fehlender Token und GitHub-Ausfall werden gemeldet', async () => {
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, gh([], 401)), /lehnt den GITHUB_TOKEN ab \(HTTP 401\)/);
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, gh([], 500)), /HTTP 500/);
  assert.match(await pruefeWorkerStarts({ ...wEnv, GITHUB_TOKEN: '' }, jetzt, gh([])), /GITHUB_TOKEN fehlt/);
  assert.match(await pruefeWorkerStarts(wEnv, jetzt, async () => { throw new Error('offline'); }), /nicht erreichbar/);
});

class FakeMessage { constructor(from, to, raw) { Object.assign(this, { from, to, raw }); } }
const mailEnv = () => { const gesendet = []; return { gesendet, env: { ...wEnv, MAIL: { send: async (m) => { gesendet.push(m); } }, MAIL_FROM: 'wacht@example.org', MAIL_TO: 'ich@example.org' } }; };

test('Wächter: Mail nur bei Problem, über die Bindung, mit lesbarem UTF-8-Text', async () => {
  const alt = beide(seite('2026-12-09T09:00:00Z'), gh([lauf('2026-12-10T08:07:00Z')]));
  const { gesendet, env: e } = mailEnv();
  assert.equal(await waechter(e, jetzt, alt, FakeMessage), true);
  assert.equal(gesendet.length, 1);
  const m = gesendet[0];
  assert.equal(m.from, 'wacht@example.org');
  assert.equal(m.to, 'ich@example.org');
  assert.match(m.raw, /^From: Kantinen-Swipe <wacht@example.org>\r\nTo: ich@example.org\r\nSubject: =\?UTF-8\?B\?/);
  assert.match(m.raw, /Message-ID: <[\w-]+@example.org>/);
  const koerper = Buffer.from(m.raw.split('\r\n\r\n')[1].replaceAll('\r\n', ''), 'base64').toString('utf8');
  assert.match(koerper, /Heute wurde noch nicht gebaut/);
  const ok = mailEnv();
  assert.equal(await waechter(ok.env, jetzt, beide(seite('2026-12-10T09:00:00Z'), gh([lauf('2026-12-10T08:07:00Z')])), FakeMessage), false);
  assert.equal(ok.gesendet.length, 0);
});

test('Wächter: Mail auch, wenn ein Push heute gebaut hat, der Worker aber nicht gestartet hat', async () => {
  const { gesendet, env: e } = mailEnv();
  assert.equal(await waechter(e, jetzt, beide(seite('2026-12-10T09:58:00Z'), gh([], 401)), FakeMessage), true);
  const koerper = Buffer.from(gesendet[0].raw.split('\r\n\r\n')[1].replaceAll('\r\n', ''), 'base64').toString('utf8');
  assert.match(koerper, /lehnt den GITHUB_TOKEN ab/);
  assert.doesNotMatch(koerper, /noch nicht gebaut/);
});

test('Wächter: fehlende Bindung oder Adressen wirft ohne zu senden', async () => {
  const { gesendet, env: e } = mailEnv();
  await assert.rejects(() => sendeMail({ ...e, MAIL_TO: '' }, 'a', 'b', FakeMessage), /MAIL_TO/);
  await assert.rejects(() => sendeMail({ ...e, MAIL: undefined }, 'a', 'b', FakeMessage), /MAIL/);
  assert.equal(gesendet.length, 0);
});

test('Wächter: läuft nur um 12 Uhr Berliner Zeit, Mo–Fr (Sommer und Winter)', () => {
  assert.equal(waechterZeit(new Date('2026-12-10T11:30:00Z')), true);  // Winter 12:30
  assert.equal(waechterZeit(new Date('2026-12-10T10:30:00Z')), false); // 11:30
  assert.equal(waechterZeit(new Date('2026-07-09T10:30:00Z')), true);  // Sommer 12:30
  assert.equal(waechterZeit(new Date('2026-07-09T11:30:00Z')), false); // 13:30
  assert.equal(waechterZeit(new Date('2026-12-12T11:30:00Z')), false); // Samstag
});

test('scheduled: Wächter-Cron löst keinen Build aus, Cron-Zeile steht in wrangler.toml', async () => {
  const echt = globalThis.fetch;
  const f = mockFetch(204);
  globalThis.fetch = f;
  try {
    await worker.scheduled({ cron: WAECHTER_CRON, scheduledTime: Date.parse('2026-12-10T10:30:00Z') }, wEnv); // 11:30, nicht dran
    assert.equal(f.calls.length, 0);
  } finally { globalThis.fetch = echt; }
  const toml = await readFile(new URL('../scheduler/wrangler.toml', import.meta.url), 'utf8');
  assert.ok(toml.includes(`"${WAECHTER_CRON}"`));
});
