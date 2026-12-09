import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyDiet } from '../diet.js';

test('Diät: Label der Kantine gewinnt', () => {
  assert.deepEqual(classifyDiet({ name: 'Lachsfilet', labels: ['Vegan'] }), { diet: 'vegan', dietGuess: false });
  assert.deepEqual(classifyDiet({ name: 'Gemüse', labels: ['Vegetarisch'] }), { diet: 'vegetarisch', dietGuess: false });
});

test('Diät: „vegan“ im Namen schlägt Fleisch-Stichwort', () => {
  assert.equal(classifyDiet({ name: 'Vegane Currywurst' }).diet, 'vegan');
});

test('Diät: Fleisch und Fisch am Namen erkannt', () => {
  assert.equal(classifyDiet({ name: 'Hähnchenbrust mit Reis' }).diet, 'fleisch');
  assert.equal(classifyDiet({ name: 'Lachsfilet' }).diet, 'fisch');
  assert.equal(classifyDiet({ name: 'Reis', allergens: [{ name: 'Fisch' }] }).diet, 'fisch');
});

test('Diät: „fleischlos“ zählt nicht als Fleisch', () => {
  assert.notEqual(classifyDiet({ name: 'Fleischlose Bolognese' }).diet, 'fleisch');
});

test('Diät: ohne Hinweis vermutlich vegetarisch (Vermutung markiert)', () => {
  assert.deepEqual(classifyDiet({ name: 'Gemüsepfanne' }), { diet: 'vegetarisch', dietGuess: true });
});
