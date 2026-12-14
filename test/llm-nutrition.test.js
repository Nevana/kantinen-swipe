import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ersetzeBeiAbweichung, leseSchwelle, STANDARD_SCHWELLE, enrichWithLlm, vergleicheMitLlm, formatVergleich, MAX_VERGLEICH_REQUESTS, validate, cacheKey, MAX_BATCH, MAX_REQUESTS, RETRY_AFTER } from '../llm-nutrition.js';

const dish = (name, extra = {}) => ({ name, description: '', kcal: null, protein: null, fat: null, ...extra });
const opts = (fetchImpl, more = {}) => ({ apiKey: 'k', model: 'x/y:free', fetchImpl, log: { warn() {} }, ...more });
const reply = (gerichte) => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ gerichte }) } }] }) });

test('validate: plausible Werte werden gerundet, Unsinn abgelehnt', () => {
  assert.deepEqual(validate({ kcal: 643, protein: 28.4, fett: 21.6 }), { kcal: 640, protein: 28, fat: 22 });
  assert.equal(validate({ kcal: 'viel', protein: 1, fett: 1 }), null);
  assert.equal(validate({ kcal: 5, protein: 1, fett: 1 }), null);
  assert.equal(validate({ kcal: 5000, protein: 1, fett: 1 }), null);
  assert.equal(validate({ kcal: 300, protein: 5, fett: 60 }), null); // Fett allein > kcal
  assert.equal(validate(null), null);
});

test('ohne Key oder Modell: keine Anfrage, nichts geändert', async () => {
  let calls = 0;
  const d = [dish('Tagesüberraschung')];
  for (const o of [{ apiKey: '' }, { model: '' }]) {
    const s = await enrichWithLlm(d, {}, opts(async () => { calls++; }, o));
    assert.equal(s.requests, 0);
  }
  assert.equal(calls, 0);
  assert.equal(d[0].kcal, null);
});

test('füllt nur Gerichte ohne Baukasten-Wert, nie Salatbar und nie vorhandene Werte', async () => {
  let body;
  const f = async (url, init) => { body = JSON.parse(init.body); return reply([{ id: 0, kcal: 600, protein: 25, fett: 20 }])(); };
  const ds = [dish('Tagesüberraschung'), dish('Salatbar pro 100 g'), dish('Pizza', { kcal: 850, protein: 32, fat: 35 })];
  const cache = {};
  const s = await enrichWithLlm(ds, cache, opts(f));
  assert.equal(s.requests, 1);
  assert.equal(s.filled, 1);
  assert.deepEqual([ds[0].kcal, ds[0].protein, ds[0].fat, ds[0].nutritionSource], [600, 25, 20, 'ki']);
  assert.equal(ds[1].kcal, null);
  assert.equal(ds[2].nutritionSource, undefined);
  assert.equal(body.model, 'x/y:free');
  assert.ok(body.messages[1].content.includes('Tagesüberraschung'));
  assert.ok(!body.messages[1].content.includes('Salatbar') && !body.messages[1].content.includes('Pizza'));
  assert.ok(cache[cacheKey(ds[0])]);
});

test('Cache: zweiter Lauf fragt nicht mehr, gleicher Name an mehreren Tagen wird mit einer Zeile bedient', async () => {
  let calls = 0;
  const f = async (...a) => { calls++; return reply([{ id: 0, kcal: 600, protein: 25, fett: 20 }])(...a); };
  const cache = {};
  const a = [dish('Tagesüberraschung'), dish('Tagesüberraschung')];
  await enrichWithLlm(a, cache, opts(f));
  assert.equal(calls, 1);
  assert.equal(a[1].kcal, 600);
  const b = [dish('Tagesüberraschung')];
  await enrichWithLlm(b, cache, opts(f));
  assert.equal(calls, 1);
  assert.equal(b[0].kcal, 600);
});

test('Fehler (429, kaputtes JSON, Netz) ändern nichts und werden nicht gecacht', async () => {
  const cases = [
    async () => ({ ok: false, status: 429 }),
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'kein json' } }] }) }),
    async () => { throw new Error('offline'); },
  ];
  for (const f of cases) {
    const d = [dish('Tagesüberraschung')];
    const cache = {};
    const s = await enrichWithLlm(d, cache, opts(f));
    assert.equal(d[0].kcal, null);
    assert.deepEqual(cache, {});
    assert.ok(s.skipped);
  }
});

test('HTTP-Fehler nennt den Grund von OpenRouter, ohne den Key', async () => {
  const d = [dish('Tagesüberraschung')];
  const f = async () => ({ ok: false, status: 429, text: async () => '{"error":{"message":"Rate limit exceeded: free-models-per-day k"}}' });
  const s = await enrichWithLlm(d, {}, opts(f));
  assert.match(s.skipped, /^HTTP 429: .*free-models-per-day/);
  const leak = await enrichWithLlm(d, {}, opts(async () => ({ ok: false, status: 401, text: async () => 'bad key k' })));
  assert.ok(!leak.skipped.includes('bad key k'));
});

test('unbrauchbare Antwort für ein Gericht: erst nach 24 h erneut fragen', async () => {
  let calls = 0;
  const f = async (...a) => { calls++; return reply([{ id: 0, kcal: 5, protein: 1, fett: 1 }])(...a); };
  const cache = {};
  const now = 1_000_000_000;
  await enrichWithLlm([dish('Rätsel')], cache, opts(f, { now }));
  await enrichWithLlm([dish('Rätsel')], cache, opts(f, { now: now + 1000 }));
  assert.equal(calls, 1);
  await enrichWithLlm([dish('Rätsel')], cache, opts(f, { now: now + RETRY_AFTER }));
  assert.equal(calls, 2);
});

test('Limits: gebündelt, höchstens MAX_REQUESTS Anfragen je Lauf', async () => {
  let calls = 0;
  const f = async (...a) => { calls++; return reply([])(...a); };
  const ds = Array.from({ length: MAX_BATCH * (MAX_REQUESTS + 1) }, (_, i) => dish(`Gericht ${i}`));
  const s = await enrichWithLlm(ds, {}, opts(f));
  assert.equal(calls, MAX_REQUESTS);
  assert.equal(s.requests, MAX_REQUESTS);
});

test('Mehrere Modelle (kommagetrennt) gehen als Fallback-Liste in einer Anfrage mit', async () => {
  let body;
  const f = async (url, init) => { body = JSON.parse(init.body); return reply([])(); };
  await enrichWithLlm([dish('Tagesüberraschung')], {}, opts(f, { model: 'a/eins:free, b/zwei:free' }));
  assert.equal(body.model, 'a/eins:free');
  assert.deepEqual(body.models, ['a/eins:free', 'b/zwei:free']);
  await enrichWithLlm([dish('Tagesüberraschung')], {}, opts(f, { model: 'a/eins:free' }));
  assert.equal(body.models, undefined);
});

test('Antwort mit Code-Zaun wird gelesen', async () => {
  const f = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '```json\n{"gerichte":[{"id":0,"kcal":500,"protein":20,"fett":15}]}\n```' } }] }) });
  const d = [dish('Tagesüberraschung')];
  await enrichWithLlm(d, {}, opts(f));
  assert.equal(d[0].kcal, 500);
});

test('Build: Key nur im Schritt „Seite bauen“, Cache-Schritte vorhanden', async () => {
  const { readFile } = await import('node:fs/promises');
  const wf = await readFile(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  assert.match(wf, /OPENROUTER_API_KEY: \$\{\{ secrets\.OPENROUTER_API_KEY \}\}/);
  assert.equal((wf.match(/secrets\.OPENROUTER_API_KEY/g) || []).length, 1);
  assert.match(wf, /nutrition\.json/);
});

test('Gegenprobe: KI schätzt bekannte Gerichte, Anzeige-Werte bleiben unberührt, Ergebnis nur im Vergleich', async () => {
  const bekannt = dish('Pizza', { kcal: 850, protein: 32, fat: 35 });
  const f = reply([{ id: 0, kcal: 700, protein: 28, fett: 30 }]);
  const cache = {};
  const s = await vergleicheMitLlm([bekannt, dish('Tagesüberraschung')], cache, opts(f));
  assert.equal(s.requests, 1);
  assert.deepEqual([bekannt.kcal, bekannt.protein, bekannt.fat, bekannt.nutritionSource], [850, 32, 35, undefined]);
  assert.deepEqual(s.rows, [{ name: 'Pizza', baukasten: { kcal: 850, protein: 32, fat: 35 }, ki: { kcal: 700, protein: 28, fat: 30 } }]);
  // zweiter Lauf: aus dem Cache, keine Anfrage, trotzdem Zeilen
  let calls = 0;
  const s2 = await vergleicheMitLlm([bekannt], cache, opts(async () => { calls++; }));
  assert.equal(calls, 0);
  assert.equal(s2.rows.length, 1);
});

test('Gegenprobe: ohne Key keine Anfrage, Fehler werden nicht gecacht, höchstens MAX_VERGLEICH_REQUESTS', async () => {
  const d = [dish('Pizza', { kcal: 850, protein: 32, fat: 35 })];
  assert.equal((await vergleicheMitLlm(d, {}, opts(async () => {}, { apiKey: '' }))).requests, 0);
  const cache = {};
  const s = await vergleicheMitLlm(d, cache, opts(async () => ({ ok: false, status: 429, text: async () => 'limit' })));
  assert.ok(s.skipped);
  assert.deepEqual(cache, {});
  let calls = 0;
  const viele = Array.from({ length: MAX_BATCH * (MAX_VERGLEICH_REQUESTS + 1) }, (_, i) => dish(`G${i}`, { kcal: 500, protein: 20, fat: 20 }));
  await vergleicheMitLlm(viele, {}, opts(async (...a) => { calls++; return reply([])(...a); }));
  assert.equal(calls, MAX_VERGLEICH_REQUESTS);
});

test('formatVergleich: Median und größte Abweichung zuerst', () => {
  const row = (name, b, k) => ({ name, baukasten: { kcal: b, protein: 20, fat: 20 }, ki: { kcal: k, protein: 20, fat: 20 } });
  const lines = formatVergleich([row('klein', 500, 510), row('groß', 500, 800), row('mittel', 500, 600)]);
  assert.match(lines[0], /3 Gerichte, mediane Abweichung kcal 20 %/);
  assert.match(lines[1], /groß .*kcal \+60 %/);
  assert.match(lines[3], /klein/);
  assert.deepEqual(formatVergleich([]), ['KI-Vergleich: keine Daten']);
});

test('Schwelle: KI_SCHWELLE lesen (leer/ungültig = Standard, „aus“ = nie)', () => {
  assert.equal(leseSchwelle(undefined), STANDARD_SCHWELLE);
  assert.equal(leseSchwelle(''), STANDARD_SCHWELLE);
  assert.equal(leseSchwelle('quatsch'), STANDARD_SCHWELLE);
  assert.equal(leseSchwelle('0'), STANDARD_SCHWELLE);
  assert.equal(leseSchwelle('25'), 25);
  assert.equal(leseSchwelle('22,5'), 22.5);
  assert.equal(leseSchwelle('aus'), null);
  assert.equal(leseSchwelle(' AUS '), null);
});

test('Abweichung: KI ersetzt Baukasten nur über der Schwelle, alle drei Werte zusammen', () => {
  const mk = (name, kcal) => dish(name, { category: 'Hauptgericht', kcal, protein: 20, fat: 20 });
  const [klar, knapp, gleich] = [mk('Klar', 500), mk('Knapp', 500), mk('Gleich', 500)];
  const cache = {};
  const ki = (d, kcal) => { cache['v:' + cacheKey(d)] = { kcal, protein: 33, fat: 11 }; };
  ki(klar, 700); // +40 %
  ki(knapp, 640); // +28 %
  ki(gleich, 500);
  const ersetzt = ersetzeBeiAbweichung([klar, knapp, gleich], cache, 30);
  assert.deepEqual(ersetzt, [{ name: 'Klar', von: '500/20/20', zu: '700/33/11', prozent: 40 }]);
  assert.deepEqual([klar.kcal, klar.protein, klar.fat, klar.nutritionSource], [700, 33, 11, 'ki']);
  assert.deepEqual([knapp.kcal, knapp.protein, knapp.nutritionSource], [500, 20, undefined]);
  assert.equal(gleich.nutritionSource, undefined);
});

test('Abweichung: Abwärts zählt auch, Schwelle null/fehlender Cache/Fehleintrag ändert nichts', () => {
  const d = dish('Eintopf', { kcal: 450, protein: 20, fat: 20 });
  const cache = { ['v:' + cacheKey(d)]: { kcal: 200, protein: 8, fat: 5 } };
  assert.deepEqual(ersetzeBeiAbweichung([d], cache, null), []);
  assert.deepEqual(ersetzeBeiAbweichung([d], {}, 30), []);
  assert.deepEqual(ersetzeBeiAbweichung([d], { ['v:' + cacheKey(d)]: { bad: 1 } }, 30), []);
  assert.equal(d.kcal, 450);
  assert.equal(ersetzeBeiAbweichung([d], cache, 30).length, 1); // -56 %
  assert.equal(d.kcal, 200);
});

test('Kategorie geht in Prompt und Cache-Schlüssel ein (Suppe ist nicht Hauptgericht)', async () => {
  assert.notEqual(cacheKey(dish('Weihnachtsmenü', { category: 'Suppe' })), cacheKey(dish('Weihnachtsmenü', { category: 'Hauptgericht' })));
  let body;
  const f = async (url, init) => { body = JSON.parse(init.body); return reply([])(); };
  await enrichWithLlm([dish('Weihnachtsmenü (klein)', { category: 'Suppe' })], {}, opts(f));
  assert.match(body.messages[1].content, /Weihnachtsmenü \(klein\) \[Suppe\]/);
  assert.match(body.messages[0].content, /kleine Portionen/);
});
