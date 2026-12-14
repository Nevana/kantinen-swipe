// Logik des Minispiels „Tablett-Rush“ (Easter Egg), ohne Browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, step, level, LIVES } from '../public/game.js';

const rng = (v) => () => v;

test('Spiel: Essen auf dem Teller gibt einen Punkt, Kuchen drei', () => {
  const s = newState(400, 800);
  s.items.push({ kind: 'good', emoji: '🍎', size: 36, x: s.x, y: s.h - 64 - 26 - 5, vy: 100, rot: 0, vr: 0 });
  s.items.push({ kind: 'bonus', emoji: '🍰', size: 36, x: s.x, y: s.h - 64 - 26 - 5, vy: 100, rot: 0, vr: 0 });
  s.spawn = 99;
  const ev = step(s, 0.016, rng(0.5));
  assert.deepEqual(ev, ['good', 'bonus']);
  assert.equal(s.score, 4);
  assert.equal(s.lives, LIVES);
});

test('Spiel: Angebranntes fangen und Essen fallen lassen kosten Leben, Angebranntes verfehlen nicht', () => {
  const s = newState(400, 800);
  s.spawn = 99;
  s.items.push({ kind: 'bad', emoji: '🔥', size: 36, x: s.x, y: s.h - 64 - 26 - 5, vy: 100, rot: 0, vr: 0 });
  s.items.push({ kind: 'good', emoji: '🍎', size: 36, x: 5, y: s.h + 100, vy: 100, rot: 0, vr: 0 });
  s.items.push({ kind: 'bad', emoji: '🔥', size: 36, x: 5, y: s.h + 100, vy: 100, rot: 0, vr: 0 });
  s.x = 300;
  s.items[0].x = 300;
  const ev = step(s, 0.016, rng(0.5));
  assert.deepEqual(ev.sort(), ['bad', 'miss']);
  assert.equal(s.lives, LIVES - 2);
  assert.equal(s.items.length, 0);
});

test('Spiel: nach dem letzten Leben ist Schluss, und es fällt nichts mehr', () => {
  const s = newState(400, 800);
  s.spawn = 99;
  s.lives = 1;
  s.items.push({ kind: 'good', emoji: '🍎', size: 36, x: 10, y: s.h + 100, vy: 100, rot: 0, vr: 0 });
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
