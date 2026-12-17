// Anonyme Statistik (Supabase): reine Logik aus public/supa.js und headers.js, /config.json im Server
// und das Verhalten im Browser mit gemockter Supabase-API (Playwright, ohne Netz).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cleanNick, parseConfig, headersFor, votePayload, roundPayload, streak } from '../public/supa.js';
import { supabaseConfig, securityHeaders } from '../headers.js';
import { startServer } from './helpers.js';

test('cleanNick: erlaubt Buchstaben, Umlaute, Ziffern; sonst null', () => {
  assert.equal(cleanNick('  Tim   Ä  '), 'Tim Ä');
  assert.equal(cleanNick('a'), null);
  assert.equal(cleanNick('<script>'), null);
  assert.equal(cleanNick('x'.repeat(17)), null);
  assert.equal(cleanNick(null), null);
});

test('parseConfig: nur https (oder localhost) und ein Schlüssel', () => {
  assert.deepEqual(parseConfig({ url: 'https://abc.supabase.co/', key: ' k ' }), { url: 'https://abc.supabase.co', key: 'k' });
  assert.equal(parseConfig({ url: 'http://abc.supabase.co', key: 'k' }), null);
  assert.equal(parseConfig({ url: 'https://abc.supabase.co', key: '' }), null);
  assert.equal(parseConfig(null), null);
});

test('headersFor: neue Schlüssel nur als apikey, alte anon-JWTs auch als Bearer', () => {
  assert.equal(headersFor('sb_publishable_x').Authorization, undefined);
  assert.equal(headersFor('eyJabc.def.ghi').Authorization, 'Bearer eyJabc.def.ghi');
});

test('votePayload: passt zu submit_vote, unbekannte Kategorie wird nicht gesendet', () => {
  const dish = { name: ' Schnitzel ', restaurantName: 'Frankfurt Pavillon', category: 'Hauptgericht', diet: 'fleisch', kcal: 912.4 };
  assert.deepEqual(votePayload(dish, { date: '2026-12-17', location: 'ffm', verdict: 'like' }), {
    p_menu_date: '2026-12-17', p_location: 'ffm', p_restaurant: 'Frankfurt Pavillon', p_dish: 'Schnitzel', p_category: 'Hauptgericht',
    p_diet: 'fleisch', p_kcal: 912, p_liked: true,
  });
  assert.equal(votePayload({ ...dish, kcal: null, diet: undefined }, { date: '2026-12-17', location: 'ffm', verdict: 'dislike' }).p_liked, false);
  assert.equal(votePayload({ ...dish, category: 'Pizza' }, { date: '2026-12-17', location: 'ffm', verdict: 'like' }), null);
  assert.equal(votePayload(dish, { date: 'gestern', location: 'ffm', verdict: 'like' }), null);
});

test('roundPayload: Stufe = lv + 1, nichts bei 0 Punkten', () => {
  assert.deepEqual(roundPayload({ score: 17, caught: 12, maxCombo: 5, lv: 2 }, 40.4, 'Tim', 'ffm'), {
    p_score: 17, p_caught: 12, p_max_combo: 5, p_level: 3, p_duration_s: 40, p_nickname: 'Tim', p_location: 'ffm',
  });
  assert.equal(roundPayload({ score: 0, caught: 0, maxCombo: 0, lv: 0 }, 10, null, 'ffm'), null);
  assert.equal(roundPayload({ score: 5, caught: 5, maxCombo: 5, lv: 0 }, 0.2, '!', 'x').p_nickname, null);
});

test('streak: Werktage in Folge, Wochenende und ein heute noch leerer Tag brechen nicht', () => {
  const days = new Set(['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16']);
  assert.equal(streak((d) => days.has(d), '2026-12-17'), 5); // Do ohne Bewertung, Mi–Do der Vorwoche zählen über das Wochenende
  assert.equal(streak((d) => days.has(d), '2026-12-19'), 0); // Samstag: Freitag fehlt
  assert.equal(streak(() => false, '2026-12-17'), 0);
});

test('supabaseConfig: aus ohne Variablen, geheimer Schlüssel wird abgelehnt', () => {
  assert.equal(supabaseConfig({}), null);
  assert.deepEqual(supabaseConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_1' }), { url: 'https://abc.supabase.co', key: 'sb_publishable_1' });
  assert.throws(() => supabaseConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_1' }));
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
  assert.throws(() => supabaseConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: jwt('service_role') }));
  assert.ok(supabaseConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: jwt('anon') }));
  assert.throws(() => supabaseConfig({ SUPABASE_URL: 'http://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_1' }));
});

test('securityHeaders: connect-src nur mit Supabase-Adresse', () => {
  assert.doesNotMatch(securityHeaders()['Content-Security-Policy'], /connect-src/);
  assert.match(securityHeaders('https://abc.supabase.co')['Content-Security-Policy'], /connect-src 'self' https:\/\/abc\.supabase\.co;/);
});

test('Server: /config.json nur, wenn Supabase eingerichtet ist', async () => {
  const ohne = await startServer({ SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' });
  try {
    assert.deepEqual(await (await fetch(ohne.base + '/config.json')).json(), {});
  } finally { ohne.stop(); }
  const mit = await startServer({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_1' });
  try {
    const r = await fetch(mit.base + '/config.json');
    assert.deepEqual(await r.json(), { url: 'https://abc.supabase.co', key: 'sb_publishable_1' });
    assert.match(r.headers.get('content-security-policy'), /connect-src 'self' https:\/\/abc\.supabase\.co/);
  } finally { mit.stop(); }
});

// ---------- Browser ----------
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const skip = chromium ? false : 'Playwright nicht installiert';
const SB = 'https://fake.supabase.co';
const R = ['DE3B1998-C11A-47BF-9FFB-5BA5329DB44C', 'Frankfurt Betriebsrestaurant'];
const menu = () => ({
  date: '2026-12-09', restaurants: [{ id: R[0], name: R[1], short: R[1] }], errors: [],
  dishes: [0, 1, 2].map((i) => ({
    key: 'k' + i, restaurantId: R[0], restaurantName: R[1], name: `Gericht ${i}`, description: '', category: 'Hauptgericht',
    image: null, allergens: [], labels: [], kcal: 500 + i, protein: 20, fat: 10, priceIntern: 3.5, priceExtern: 6, diet: 'vegetarisch',
  })),
});
const STATS = {
  totals: { votes: 40, likes: 30, rounds: 7, days: 3 },
  leaderboard: { today: [], week: [{ name: 'Tim', score: 42, level: 6 }, { name: 'Anonym', score: 17, level: 3 }], all: [{ name: 'Profi', score: 99, level: 13 }] },
  topDishes: [{ dish: 'Schnitzel', restaurant: 'Pavillon', location: 'ffm', likes: 9, nopes: 1 }],
  flopDishes: [{ dish: 'Rosenkohl', restaurant: 'Pavillon', location: 'ffm', likes: 0, nopes: 6 }],
  categories: [{ category: 'Hauptgericht', likes: 30, total: 40 }], diets: [{ diet: 'vegan', likes: 3, total: 4 }],
  kcal: { liked: 712, noped: 901 }, weekdays: [{ day: 1, n: 10 }, { day: 3, n: 4 }], hours: [{ hour: 11, n: 9 }, { hour: 13, n: 2 }],
  daily: [{ day: '2026-12-08', likes: 5, nopes: 2, rounds: 1 }, { day: '2026-12-09', likes: 25, nopes: 8, rounds: 6 }],
  heatmap: [{ day: 1, hour: 11, n: 9 }, { day: 3, hour: 12, n: 4 }],
  scores: [{ bucket: 10, n: 3 }, { bucket: 40, n: 1 }],
  kcalBins: [{ bin: 400, likes: 10, nopes: 3 }, { bin: 800, likes: 20, nopes: 7 }],
  restaurants: [{ restaurant: 'Frankfurt Pavillon', location: 'ffm', likes: 20, total: 25 }],
  nutrition: [{ day: '2026-12-16', dishes: 150, compared: 140, median_kcal: 17, replaced: 120, threshold: 10 }],
};

let srv, srvOff, browser;
before(async () => {
  if (!chromium) return;
  srv = await startServer({ SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' });
  srvOff = await startServer({ SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' });
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  srv?.stop();
  srvOff?.stop();
});

// Öffnet die App (oder path) und zeichnet alle Supabase-Aufrufe auf: calls = [{ name, body, headers }]
async function open({ base = srv.base, path = '/', init, fresh = false, viewport = { width: 390, height: 844 } } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: true });
  if (fresh) await ctx.addInitScript(() => { window.__ohneEinwilligung = true; });
  await ctx.addInitScript(() => { localStorage.setItem('swipe-intro', '1'); if (!window.__ohneEinwilligung) localStorage.setItem('swipe-stats', 'ja'); });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00+01:00'));
  const calls = [];
  let n = 0;
  await page.route(SB + '/**', async (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    calls.push({ name, body: r.request().postDataJSON(), headers: r.request().headers() });
    const json = name === 'submit_vote' ? `00000000-0000-4000-8000-00000000000${n++}` : name === 'public_stats' ? STATS : name === 'submit_round' ? { week: 3, all: 9 } : true;
    await r.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.goto(base + path);
  return { page, calls, close: () => ctx.close() };
}
const wait = (cond) => (async () => { for (let i = 0; i < 50 && !cond(); i++) await new Promise((r) => setTimeout(r, 50)); })();

test('Swipe sendet eine anonyme Bewertung, Rückgängig löscht genau diese', { skip }, async () => {
  const { page, calls, close } = await open();
  await page.waitForSelector('.card.top');
  await page.keyboard.press('ArrowRight');
  await wait(() => calls.some((c) => c.name === 'submit_vote'));
  const vote = calls.find((c) => c.name === 'submit_vote');
  assert.equal(vote.headers.apikey, 'sb_publishable_test');
  assert.equal(vote.headers.authorization, undefined);
  assert.deepEqual(vote.body, {
    p_menu_date: '2026-12-09', p_location: 'ffm', p_restaurant: R[1], p_dish: 'Gericht 0', p_category: 'Hauptgericht', p_diet: 'vegetarisch', p_kcal: 500, p_liked: true,
  });
  // Die ID steht neben den Bewertungen im selben Eintrag
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('swipe:2026-12-09')).votes?.k0);
  await page.waitForTimeout(350);
  await page.keyboard.press('z');
  await wait(() => calls.some((c) => c.name === 'undo_vote'));
  assert.deepEqual(calls.find((c) => c.name === 'undo_vote').body, { p_id: '00000000-0000-4000-8000-000000000000' });
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe:2026-12-09')), null);
  // Keine Geräte-ID o. Ä. in irgendeinem Aufruf
  for (const c of calls) assert.ok(!JSON.stringify(c.body).match(/device|user|ip/i));
  await close();
});

test('Abgeschaltet: keine Bewertung geht raus', { skip }, async () => {
  const { page, calls, close } = await open({ init: () => localStorage.setItem('swipe-stats', 'aus') });
  await page.waitForSelector('.card.top');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  await page.waitForTimeout(300);
  assert.deepEqual(calls.filter((c) => c.name === 'submit_vote'), []);
  assert.ok(await page.locator('#stats-link').isVisible()); // die Statistik ansehen geht trotzdem
  await close();
});

test('Ohne Supabase: kein Statistik-Link, keine Aufrufe', { skip }, async () => {
  const { page, calls, close } = await open({ base: srvOff.base });
  await page.waitForSelector('.card.top');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  assert.equal(await page.locator('#stats-link').isVisible(), false);
  assert.equal(calls.length, 0);
  await close();
});

test('Spielende: Platz aus onScore erscheint mit Link zur Bestenliste', { skip }, async () => {
  const { page, calls, close } = await open();
  await page.waitForSelector('.card.top');
  // Spiel direkt mit einem Leben und festem Zufall starten (onScore wie in app.js simuliert)
  await page.evaluate(async () => {
    const { startGame } = await import('./game.js');
    startGame({ lives: 1, countdown: false, rng: () => 0.99, onScore: () => Promise.resolve({ week: 3, all: 9 }) });
  });
  await page.click('.game-go');
  await page.waitForSelector('.game-rank:not([hidden])', { timeout: 15000 });
  assert.match(await page.locator('.game-rank').textContent(), /Platz 3 diese Woche/);
  assert.equal(await page.locator('.game-rank a').getAttribute('href'), 'stats.html');
  assert.equal(calls.filter((c) => c.name === 'submit_round').length, 0); // eigenes onScore, nichts an Supabase
  await close();
});

test('Statistikseite: Zahlen, Bestenliste, Spitzname und Abschalten', { skip }, async () => {
  const { page, calls, close } = await open({ path: '/stats.html', init: () => { localStorage.setItem('swipe:2026-12-08', JSON.stringify({ decisions: { a: 'like' } })); localStorage.setItem('swipe-location', 'ffm'); } });
  await page.waitForSelector('#stats-content:not([hidden])');
  assert.deepEqual(calls.find((c) => c.name === 'public_stats').body, { p_location: 'ffm' });
  assert.match(await page.locator('#kpis').textContent(), /Bewertungen40.*Like-Quote75 %.*Spiele7/);
  // Diagramme: Säulen, Heatmap, Gauge, Linie; Tooltip beim Zeigen
  assert.ok(await page.locator('#ch-daily svg path.f-like').count() >= 2);
  assert.ok(await page.locator('#ch-daily svg path.bar-nope').count() >= 2);
  assert.equal(await page.locator('#ch-heat .heat-c[data-l="5"]').count(), 1);
  assert.match(await page.locator('#ch-gauge').textContent(), /75 %/);
  assert.ok(await page.locator('#ch-ki svg circle.dot').count() >= 1);
  assert.match(await page.locator('#stats-rest').textContent(), /Pavillon/);
  await page.locator('#ch-heat .heat-c[data-l="5"]').hover();
  assert.match(await page.locator('#tip').textContent(), /Montag, 11–12 Uhr.*9 Aktionen/);
  assert.deepEqual(await page.locator('#stats-board .board-name').allTextContents(), ['Tim', 'Anonym']);
  await page.click('[data-board="all"]');
  assert.deepEqual(await page.locator('#stats-board .board-name').allTextContents(), ['Profi']);
  assert.match(await page.locator('#stats-top').textContent(), /Schnitzel.*♥ 9/);
  assert.match(await page.locator('#stats-cats').textContent(), /75 %\(40\)/);
  assert.ok(await page.locator('#ki-panel').isVisible());
  assert.match(await page.locator('#stats-streak').textContent(), /1 Werktag in Folge/);
  // Standort wechseln lädt neu
  await page.click('.stats-loc[data-loc=""]');
  await wait(() => calls.filter((c) => c.name === 'public_stats').length === 2);
  assert.deepEqual(calls.filter((c) => c.name === 'public_stats')[1].body, { p_location: null });
  // Spitzname
  await page.fill('#nick-input', '<b>');
  await page.click('#nick-form button');
  assert.match(await page.locator('#nick-msg').textContent(), /2 bis 16 Zeichen/);
  await page.fill('#nick-input', 'Kantinen Kalle');
  await page.click('#nick-form button');
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-nick')), 'Kantinen Kalle');
  // Abschalten
  await page.click('#optout');
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-stats')), 'aus');
  // Kein seitliches Scrollen, Eingabe ≥ 16 px, Tap-Ziele ≥ 40 px
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, fs: parseFloat(getComputedStyle(document.getElementById('nick-input')).fontSize) }));
  assert.equal(m.sw, m.cw);
  assert.ok(m.fs >= 16);
  for (const sel of ['.stats-back', '.stats-loc', '[data-board="week"]', '#nick-form button']) {
    const b = await page.locator(sel).first().boundingBox();
    assert.ok(b.width >= 40 && b.height >= 40, sel);
  }
  await close();
});

test('Einwilligung: vorher geht nichts raus, „Nein“ bleibt nein, „Ja“ sendet', { skip }, async () => {
  const { page, calls, close } = await open({ fresh: true });
  await page.waitForSelector('#consent:not([hidden])');
  assert.ok(await page.locator('#stats-btn').isVisible(), 'Statistik-Knopf in der Kopfzeile');
  const sb = await page.locator('#stats-btn').boundingBox();
  assert.ok(sb.width >= 40 && sb.height >= 40, 'Statistik-Knopf ≥ 40 px');
  const yes = await page.locator('#consent-yes').boundingBox(), no = await page.locator('#consent-no').boundingBox();
  assert.equal(Math.round(yes.width), Math.round(no.width), 'beide Antworten gleich groß');
  await page.keyboard.press('ArrowRight'); // Dialog fängt die Taste ab, im Hintergrund wird nicht geswiped
  await page.click('#consent-no');
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-stats')), 'aus');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  assert.equal(calls.filter((c) => c.name === 'submit_vote').length, 0);
  await page.reload();
  await page.waitForSelector('.card.top');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#consent').isVisible(), false, 'nur einmal fragen');
  await close();
  // Ja: ab dann wird gesendet
  const b = await open({ fresh: true });
  await b.page.waitForSelector('#consent:not([hidden])');
  await b.page.click('#consent-yes');
  await b.page.keyboard.press('ArrowRight');
  await wait(() => b.calls.some((c) => c.name === 'submit_vote'));
  assert.equal(await b.page.evaluate(() => localStorage.getItem('swipe-stats')), 'ja');
  await b.close();
});

test('Statistikseite: ohne Einwilligung fragt ein Panel, Ja blendet es aus', { skip }, async () => {
  const { page, close } = await open({ fresh: true, path: '/stats.html' });
  await page.waitForSelector('#consent-panel:not([hidden])');
  assert.equal(await page.locator('#optout').isChecked(), false);
  await page.click('#consent-panel #consent-yes');
  assert.equal(await page.locator('#consent-panel').isVisible(), false);
  assert.equal(await page.locator('#optout').isChecked(), true);
  await close();
});

test('Dashboard auf dem Desktop: Raster mit mehreren Spalten, kein Überlauf', { skip }, async () => {
  const { page, close } = await open({ path: '/stats.html', viewport: { width: 1440, height: 900 } });
  await page.waitForSelector('#stats-content:not([hidden])');
  const r = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    kpiTop: [...document.querySelectorAll('.kpi')].map((k) => Math.round(k.getBoundingClientRect().top)),
  }));
  assert.equal(r.sw, 0);
  assert.equal(new Set(r.kpiTop).size, 1, 'Kennzahlen in einer Zeile');
  await close();
});

test('Statistikseite ohne Supabase sagt das', { skip }, async () => {
  const { page, close } = await open({ base: srvOff.base, path: '/stats.html' });
  await page.waitForFunction(() => /nicht eingerichtet/.test(document.getElementById('stats-state').textContent));
  assert.equal(await page.locator('#nick-form').isVisible(), false);
  await close();
});
