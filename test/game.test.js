// Logik des Minispiels „Tablett-Rush“ (Easter Egg), ohne Browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, step, level, levelName, mult, rank, addScore, cleanTop, tempo, nextRank, levelProgress, LIVES } from '../public/game.js';

const rng = (v) => () => v;
const item = (s, kind, over = {}) => s.items.push({ kind, emoji: '🍎', size: 36, x: s.x, y: s.h - 64 - 26 - 5, vy: 100, rot: 0, vr: 0, ...over });

test('Spiel: Essen auf dem Teller gibt einen Punkt, Kuchen drei', () => {
  const s = newState(400, 800);
  item(s, 'good'); item(s, 'bonus');
  s.spawn = 99;
  const ev = step(s, 0.016, rng(0.5));
  assert.deepEqual(ev, ['good', 'bonus']);
  assert.equal(s.score, 4);
  assert.equal(s.lives, LIVES);
  assert.equal(s.log[0].text, '+1');
});

test('Spiel: Combo ×2 ab 5, ×3 ab 10, höchstens ×4, Verpasstes und Angebranntes/Verdorbenes setzen zurück', () => {
  assert.deepEqual([0, 4, 5, 10, 15, 99].map(mult), [1, 1, 2, 3, 4, 4]);
  const s = newState(400, 800);
  s.spawn = 99;
  for (let i = 0; i < 6; i++) { item(s, 'good'); step(s, 0.016, rng(0.5)); }
  assert.equal(s.combo, 6);
  assert.equal(s.score, 5 + 2); // fünf Treffer à 1, der sechste doppelt
  assert.equal(s.maxCombo, 6);
  item(s, 'bad'); step(s, 0.016, rng(0.5));
  assert.equal(s.combo, 0);
  assert.equal(s.maxCombo, 6);
});

test('Spiel: Angebranntes fangen und Essen fallen lassen kosten Leben, Angebranntes verfehlen nicht', () => {
  const s = newState(400, 800);
  s.spawn = 99;
  s.x = 300;
  item(s, 'bad', { x: 300 });
  item(s, 'good', { x: 5, y: s.h + 100 });
  item(s, 'bad', { x: 5, y: s.h + 100 });
  const ev = step(s, 0.016, rng(0.5));
  assert.deepEqual(ev.sort(), ['bad', 'miss']);
  assert.equal(s.lives, LIVES - 2);
  assert.equal(s.items.length, 0);
});

test('Spiel: ❤️ gibt ein Leben zurück (nie über das Maximum)', () => {
  const s = newState(400, 800, { lives: 3 });
  s.spawn = 99; s.lives = 2;
  item(s, 'heart'); item(s, 'heart');
  assert.deepEqual(step(s, 0.016, rng(0.5)), ['heart', 'heart']);
  assert.equal(s.lives, 3);
});

test('Spiel: ☕ macht schneller und gibt Extrapunkte, Effekt läuft nach sechs Sekunden aus', () => {
  const s = newState(400, 800);
  s.spawn = 99;
  item(s, 'coffee', { emoji: '☕' });
  assert.deepEqual(step(s, 0.016, rng(0.5)), ['coffee']);
  assert.equal(s.coffee, 6);
  assert.equal(tempo(s), 1.3);
  item(s, 'good');
  step(s, 0.016, rng(0.5));
  assert.equal(s.score, 2); // 1 Punkt + 1 Koffein-Bonus
  const a = newState(400, 800), b = newState(400, 800);
  a.spawn = b.spawn = 99; b.coffee = 3;
  item(a, 'good', { y: 100, x: 5 }); item(b, 'good', { y: 100, x: 5 });
  step(a, 0.05, rng(0.5)); step(b, 0.05, rng(0.5));
  assert.ok(b.items[0].y > a.items[0].y); // fällt schneller
  for (let i = 0; i < 200; i++) step(s, 0.05, rng(0.5));
  assert.equal(s.coffee, 0);
  assert.equal(tempo(s), 1);
});

test('Spiel: Deftiges bremst kurz, Leichtes nicht, beides zusammen hebt sich fast auf', () => {
  const s = newState(400, 800);
  s.spawn = 99;
  item(s, 'good', { emoji: '🥗' });
  step(s, 0.016, rng(0.5));
  assert.equal(s.heavy, 0);
  assert.equal(tempo(s), 1);
  item(s, 'good', { emoji: '🍔' });
  assert.deepEqual(step(s, 0.016, rng(0.5)), ['good', 'heavy']);
  assert.ok(s.heavy > 2.9);
  assert.equal(tempo(s), 0.8);
  item(s, 'good', { emoji: '🍟' }); // zweites Deftiges direkt danach: Effekt verlängert sich, ohne neues Popup
  assert.deepEqual(step(s, 0.016, rng(0.5)), ['good']);
  s.coffee = 5;
  assert.ok(Math.abs(tempo(s) - 1.04) < 1e-9);
  const a = newState(400, 800), b = newState(400, 800);
  a.spawn = b.spawn = 99; b.heavy = 3;
  item(a, 'good', { y: 100, x: 5 }); item(b, 'good', { y: 100, x: 5 });
  step(a, 0.05, rng(0.5)); step(b, 0.05, rng(0.5));
  assert.ok(b.items[0].y < a.items[0].y);
});

test('Spiel: ❤️ erscheint nur, wenn ein Leben fehlt', () => {
  const full = newState(400, 800), hurt = newState(400, 800);
  hurt.lives = 2;
  const kinds = (s) => { const out = new Set(); for (let i = 0; i < 4000; i++) { s.spawn = 0; s.items = []; step(s, 0.001, Math.random); for (const it of s.items) out.add(it.kind); } return out; };
  assert.equal(kinds(full).has('heart'), false);
  assert.equal(kinds(hurt).has('heart'), true);
});

test('Spiel: Stufenwechsel meldet sich, Namen laufen nicht über das Ende', () => {
  const s = newState(400, 800);
  s.spawn = 99; s.score = 7;
  item(s, 'good');
  assert.deepEqual(step(s, 0.016, rng(0.5)), ['good', 'level']);
  assert.equal(s.lv, 1);
  assert.match(s.log.at(-1).text, /Stufe 2: Mittagsansturm/);
  assert.equal(levelName(99), 'Michelin-Wahnsinn');
});

test('Spiel: nach dem letzten Leben ist Schluss, und es fällt nichts mehr', () => {
  const s = newState(400, 800, { lives: 1 });
  s.spawn = 99;
  item(s, 'good', { x: 10, y: s.h + 100 });
  assert.ok(step(s, 0.016).includes('over'));
  assert.equal(s.over, true);
  assert.equal(s.lives, 0);
  assert.deepEqual(step(s, 0.016), []);
});

test('Spiel: neue Gegenstände entstehen im Spielfeld, mit der Zeit wird es schneller', () => {
  const s = newState(360, 700);
  for (let i = 0; i < 200; i++) step(s, 0.05, Math.random);
  for (const it of s.items) assert.ok(it.x >= 0 && it.x <= 360);
  assert.equal(level(0), 0);
  assert.equal(level(16), 2);
  const a = newState(360, 700), b = newState(360, 700);
  b.score = 40; a.spawn = b.spawn = 0;
  step(a, 0.01, rng(0.5)); step(b, 0.01, rng(0.5));
  assert.ok(b.items[0].vy > a.items[0].vy);
});

test('Bestenliste: höchstens 5, absteigend, Rekord erkannt, kaputte Daten werden ignoriert', () => {
  let top = [];
  for (const n of [5, 12, 3, 9, 7, 20]) top = addScore(top, n).top;
  assert.deepEqual(top, [20, 12, 9, 7, 5]);
  assert.equal(addScore(top, 21).isRecord, true);
  assert.equal(addScore(top, 20).isRecord, false);
  assert.equal(addScore([], 0).isRecord, false);
  assert.deepEqual(cleanTop('kaputt'), []);
  assert.deepEqual(cleanTop([3, 'x', null, -2, NaN, 8.7, 1]), [8, 3, 1]);
  assert.equal(rank(0), 'Küchen-Neuling');
  assert.equal(rank(30), 'Kantinenprofi');
  assert.equal(rank(500), 'Mittagslegende');
});

test('Spiel: Schlechtes ist eindeutig verdorben oder verbrannt, nie Essbares wie Zwiebel oder Chili', async () => {
  const { BAD, GOOD } = await import('../public/game.js');
  assert.deepEqual(BAD, ['🔥', '🦠', '🪰', '🪳']);
  for (const e of BAD) assert.equal(GOOD.includes(e), false);
});

test('Spiel: nächster Rang und Fortschritt in der Stufe', () => {
  assert.deepEqual(nextRank(0), { min: 10, name: 'Tablett-Träger', left: 10 });
  assert.deepEqual(nextRank(24), { min: 25, name: 'Kantinenprofi', left: 1 });
  assert.equal(nextRank(80), null);
  assert.equal(nextRank(500), null);
  assert.deepEqual([0, 4, 7, 8, 12].map(levelProgress), [0, 0.5, 0.875, 0, 0.5]);
});
