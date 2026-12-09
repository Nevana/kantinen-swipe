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

test('Diät: typische Fleischgerichte ohne Tier im Namen', () => {
  for (const name of [
    'Wiener Schnitzel', 'Jägerschnitzel', 'Cordon Bleu', 'Gulasch', 'Rouladen', 'Sauerbraten', 'Braten mit Soße',
    'Haxe', 'Eisbein', 'Ragout', 'Geschnetzeltes', 'Königsberger Klopse', 'Spare Ribs', 'Hot Dog', 'Tafelspitz',
    'Kotelett', 'Pasta Carbonara', 'Pizza Hawaii', 'Hamburger', 'Cheeseburger',
  ]) {
    assert.equal(classifyDiet({ name }).diet, 'fleisch', name);
  }
});

test('Diät: weitere Fischgerichte', () => {
  for (const name of ['Karpfen blau', 'Pizza Tonno', 'Sushi-Box', 'Oktopus-Salat', 'Wels mit Reis', 'Aal grün']) {
    assert.equal(classifyDiet({ name }).diet, 'fisch', name);
  }
});

test('Diät: Gemüsevarianten bleiben vegetarisch', () => {
  for (const name of [
    'Sellerieschnitzel', 'Sellerie-Schnitzel', 'Kohlrabischnitzel', 'Pilzragout', 'Linsengulasch', 'Kürbisgulasch',
    'Kohlrouladen', 'Gemüsebraten', 'Nussbraten', 'Veggie Schnitzel', 'Vegetarisches Gulasch', 'Falafel', 'Wasserspinat',
  ]) {
    assert.notEqual(classifyDiet({ name }).diet, 'fleisch', name);
    assert.notEqual(classifyDiet({ name }).diet, 'fisch', name);
  }
});
