import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './helpers.js';

const read = (f) => readFile(path.join(ROOT, 'public', f), 'utf8');

test('styles.css: Klammern sind ausgeglichen', async () => {
  const css = (await read('styles.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  assert.equal(open, close);
});

test('index.html: jede im Code genutzte ID existiert', async () => {
  const html = await read('index.html');
  const js = await read('app.js');
  const used = [...js.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]);
  assert.ok(used.length > 5);
  for (const id of new Set(used)) {
    if (js.includes(`.id = '${id}'`)) continue; // zur Laufzeit erzeugt
    assert.ok(html.includes(`id="${id}"`), `#${id} fehlt in index.html`);
  }
});

test('index.html: verlinkte lokale Dateien existieren', async () => {
  const html = await read('index.html');
  for (const m of html.matchAll(/(?:href|src)="([^":#]+)"/g)) {
    await readFile(path.join(ROOT, 'public', m[1])).catch(() => assert.fail(`${m[1]} fehlt`));
  }
});

test('Seite bleibt für Suchmaschinen gesperrt (noindex im Build)', async () => {
  const build = await readFile(path.join(ROOT, 'build-static.js'), 'utf8');
  assert.match(build, /noindex/);
});

test('Datumsauswahl-Eingabe ist entfernt (nur Tagesleiste)', async () => {
  assert.ok(!(await read('index.html')).includes('type="date"'));
});

test('Build schreibt Sicherheits-Header als dist/_headers', async () => {
  const build = await readFile(path.join(ROOT, 'build-static.js'), 'utf8');
  assert.match(build, /_headers/);
  assert.match(build, /SECURITY_HEADERS/);
});
