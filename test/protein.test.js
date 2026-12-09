import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateProtein } from '../protein.js';

test('protein: bekannte Stichwörter', () => {
  assert.equal(estimateProtein({ name: 'Wiener Schnitzel' }), 45);
  assert.equal(estimateProtein({ name: 'Gemüsesuppe' }), 8);
  assert.equal(estimateProtein({ name: 'Pommes' }), 5);
});

test('protein: Salatbar nicht schätzbar, ohne Treffer und Preis null', () => {
  assert.equal(estimateProtein({ name: 'Salatbar' }), null);
  assert.equal(estimateProtein({ name: 'xyz' }), null);
});

test('protein: ohne Treffer Schätzung nach Preis', () => {
  assert.equal(estimateProtein({ name: 'xyz', priceIntern: 1 }), 4);
  assert.equal(estimateProtein({ name: 'xyz', priceIntern: 2.5 }), 10);
  assert.equal(estimateProtein({ name: 'xyz', priceIntern: 4 }), 30);
});

test('protein: Treffer über die Beschreibung', () => {
  assert.equal(estimateProtein({ name: 'Tagesgericht', description: 'mit Hähnchen' }), 45);
});
