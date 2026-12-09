import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateKcal } from '../kcal.js';

test('kcal: bekannte Stichwörter, auf 50 gerundet', () => {
  assert.equal(estimateKcal({ name: 'Pizza Margherita' }), 900);
  assert.equal(estimateKcal({ name: 'Gemüsesuppe' }), 200);
  assert.equal(estimateKcal({ name: 'Orientalische Bowl mit Falafel, Auberginencreme' }), 600); // Bowl vor Falafel
  assert.equal(estimateKcal({ name: 'Gefüllte Falafel' }), 750);
  assert.equal(estimateKcal({ name: 'Grünkohleintopf mit Kartoffeln, Zwiebeln und Mettwurst' }), 750);
  assert.equal(estimateKcal({ name: 'Lammnüßchen mit Sc. Bernaise, Speckbohnen und Kürbis-Maiskuchen' }), 650);
});

test('kcal: ohne Treffer und ohne Preis keine Schätzung', () => {
  assert.equal(estimateKcal({ name: 'Salatbar' }), null);
  assert.equal(estimateKcal({ name: 'xyz' }), null);
});

test('kcal: ohne Treffer Schätzung nach Preis', () => {
  assert.equal(estimateKcal({ name: 'xyz', priceIntern: 1 }), 150);
  assert.equal(estimateKcal({ name: 'xyz', priceIntern: 2.5 }), 350);
  assert.equal(estimateKcal({ name: 'xyz', priceIntern: 4 }), 650);
});

test('kcal: Ergebnis ist immer ein Vielfaches von 50', () => {
  for (const name of ['Pizza', 'Suppe', 'Currywurst', 'Pasta', 'xyz']) {
    const k = estimateKcal({ name, priceIntern: 4 });
    assert.equal(k % 50, 0, name);
  }
});
