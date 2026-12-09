import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateFat, estimateKcal, estimateProtein, TERMS } from '../kcal.js';

const f = (name, description = '', category) => estimateFat({ name, description, category });

test('fett: Baukasten zählt Hauptkomponente, Beilage und Extras zusammen', () => {
  assert.equal(f('Fish & Chips', 'Kräuter-Senf-Remoulade | Zitrone', 'Hauptgericht'), 50);
  assert.equal(f('Schweineschnitzel "Wiener Art" |', 'Pommes frites | Zitrone', 'Hauptgericht'), 50);
  assert.equal(f('Hähnchenbrust | Wokgemüse | Bratnudeln', '', 'Hauptgericht'), 20);
  assert.equal(f('Currywurst [Bock oder Brat] | hausgemachte Sauce | Pommes frites', '', 'Hauptgericht'), 60); // nicht als Curry mit Reis
  assert.equal(f('Fleischkäse', 'Bratkartoffeln | Spiegelei', 'Hauptgericht'), 65); // kein Käse-Extra, Spiegelei zählt dazu
  assert.equal(f('Käsekuchen', '', 'Dessert'), f('Cheesecake', '', 'Dessert'));
  assert.ok(f('Ofenkartoffel | überbacken | Schmand | Cheddar', '', 'Hauptgericht') > f('Ofenkartoffel', '', 'Hauptgericht'));
  assert.ok(f('Hähnchenbrust |', 'Pommes frites', 'Hauptgericht') > f('Hähnchenbrust |', 'Reis', 'Hauptgericht'));
});

test('fett: Suppe, Dessert, Beilage, Getränk', () => {
  assert.equal(f('Salzkartoffeln', '', 'Beilage'), 1);
  assert.equal(f('Pommes frites', '', 'Beilage'), 20);
  assert.equal(f('Obstsalat', '', 'Dessert'), 0);
  assert.equal(f('Mousse au Chocolate', '', 'Dessert'), 15);
  assert.equal(f('Milchreis | Erdbeerragout', '', 'Dessert'), 5);
  assert.equal(f('Holunder-Limonade', '', 'Getränk'), 0);
  assert.ok(estimateFat({ name: 'Tomatencreme Suppe', category: 'Suppe', slot: 'Suppe Groß' }) > f('Tomatencreme Suppe', '', 'Suppe'));
});

test('fett: unbekannt genau dann, wenn kcal und Protein unbekannt sind', () => {
  for (const [name, category] of [['Salatbar'], ['Frische Salate pro kg', 'Salat'], ['xyz', 'Hauptgericht'], ['Beilage klein', 'Beilage']]) {
    const d = { name, category, priceIntern: 4 };
    assert.equal(estimateFat(d), null, name);
    assert.equal(estimateKcal(d), null, name);
    assert.equal(estimateProtein(d), null, name);
  }
});

test('fett: jeder Begriff hat einen Fettwert, Fett passt zu den kcal', () => {
  for (const [re, , kcal, , fat] of TERMS) {
    assert.ok(fat === null ? kcal === null : Number.isFinite(fat) && fat >= 0, String(re));
    if (fat !== null) assert.ok(fat * 9 <= kcal, `${re}: ${fat} g Fett = ${fat * 9} kcal > ${kcal} kcal`);
  }
  // auch zusammengesetzt: Fett liefert nie mehr Energie als das ganze Gericht (Rundung ±50 kcal)
  for (const [name, description] of [['Fleischkäse', 'Bratkartoffeln | Spiegelei'], ['Bratwurstschnecke vom Schwein mit Rahmgemüse und Kartoffelpürree', ''],
    ['Pizza "Western Style"', 'Bacon | BBQ-Sauce | Käse'], ['Apfelstrudel', 'Zimtsauce | Sahne'], ['Schweizer Wurstsalat | Käse', 'Bratkartoffeln']]) {
    const d = { name, description, category: 'Hauptgericht' };
    assert.ok(estimateFat(d) * 9 <= estimateKcal(d) + 50, `${name}: ${estimateFat(d)} g Fett bei ${estimateKcal(d)} kcal`);
  }
});
