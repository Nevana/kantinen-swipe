// Farbkontraste direkt aus styles.css (WCAG 2.x): Text mindestens 4,5:1, Icons und Rahmen mindestens 3:1, in Hell und Dunkel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './helpers.js';

const css = await readFile(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const baseLight = vars(css.match(/:root \{([^}]*)\}/)[1]);
const baseDark = { ...baseLight, ...vars(css.match(/:root\[data-theme="dark"\] \{([^}]*)\}/)[1]) };
const light = baseLight;
const dark = baseDark;
// Farbthemen (data-palette): jedes in Hell und Dunkel
const PALETTES = ['nordic', 'editorial', 'ink'];
const palette = (id, mode) => {
  const l = vars(css.match(new RegExp(`:root\\[data-palette="${id}"\\] \\{([^}]*)\\}`))[1]);
  if (mode === 'hell') return l;
  return { ...l, ...vars(css.match(new RegExp(`:root\\[data-palette="${id}"\\]\\[data-theme="dark"\\] \\{([^}]*)\\}`))[1]) };
};

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const WHITE = '#ffffff';

const sets = [['hell', light], ['dunkel', dark]];
for (const id of PALETTES) for (const m of ['hell', 'dunkel']) sets.push([`${id}, ${m}`, palette(id, m)]);
for (const [name, v] of sets) {
  test(`Farbthema (${name}): alle Variablen gesetzt`, () => {
    for (const k of Object.keys(baseLight).filter((k) => /^#/.test(baseLight[k]))) assert.ok(v[k], `--${k} fehlt`);
  });
  test(`Kontrast (${name}): Text und Beschriftungen`, () => {
    const pairs = [
      ['text auf bg', v.text, v.bg], ['text auf surface', v.text, v.surface],
      ['muted auf bg', v.muted, v.bg], ['muted auf surface', v.muted, v.surface], ['muted auf chip', v.muted, v.chip],
      ['accent-text auf bg', v['accent-text'], v.bg], ['accent-text auf surface', v['accent-text'], v.surface],
      ['like-text auf surface', v['like-text'] || v.like, v.surface],
      ['weiß auf accent', WHITE, v.accent], ['weiß auf like', WHITE, v.like], ['weiß auf nope-fill', WHITE, v['nope-fill']],
    ];
    for (const [n, f, b] of pairs) assert.ok(ratio(f, b) >= 4.5, `${n}: ${ratio(f, b).toFixed(2)}:1 (${f} auf ${b})`);
  });
  test(`Kontrast (${name}): Icons (✗) mindestens 3:1`, () => {
    for (const bg of [v.bg, v.surface]) assert.ok(ratio(v.nope, bg) >= 3, `nope auf ${bg}: ${ratio(v.nope, bg).toFixed(2)}:1`);
  });
}

test('Kontrast: Veg-Chip (hell) und Fokusrahmen', () => {
  const veg = css.match(/\.chip\.label\.veg \{ background: (#[0-9a-f]{6}); color: (#[0-9a-f]{6});/i);
  assert.ok(veg, 'Veg-Chip nicht gefunden');
  assert.ok(ratio(veg[2], veg[1]) >= 4.5, `Veg-Chip ${ratio(veg[2], veg[1]).toFixed(2)}:1`);
  for (const v of sets.map((x) => x[1])) for (const bg of [v.bg, v.surface]) assert.ok(ratio(v['accent-text'], bg) >= 3, 'Fokusrahmen zu schwach');
});

test('Kontrast: Nährwert-Chips (kcal, Protein, Fett) in Hell und Dunkel', () => {
  for (const cls of ['kcal', 'protein', 'fett']) {
    const l = css.match(new RegExp(`\\n\\.chip\\.${cls} \\{ background: (#[0-9a-f]{6}); color: (#[0-9a-f]{6});`, 'i'));
    const d = css.match(new RegExp(`:root\\[data-theme="dark"\\] \\.chip\\.${cls} \\{ background: (#[0-9a-f]{6}); color: (#[0-9a-f]{6});`, 'i'));
    assert.ok(l && d, `Chip ${cls} nicht gefunden`);
    for (const [mode, m] of [['hell', l], ['dunkel', d]]) {
      assert.ok(ratio(m[2], m[1]) >= 4.5, `Chip ${cls} (${mode}): ${ratio(m[2], m[1]).toFixed(2)}:1`);
    }
  }
});
