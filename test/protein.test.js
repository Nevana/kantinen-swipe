import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateProtein, estimateKcal, TERMS } from '../kcal.js';

const p = (name, description = '', category, priceIntern = null) => estimateProtein({ name, description, category, priceIntern });

test('protein: Baukasten zählt Hauptkomponente, Beilage und Käse zusammen', () => {
  // früher 4 bzw. 5 g, weil nur „Kartoffel“ bzw. „Reis“ zählte
  assert.equal(p('Fleischkäse', 'Bratkartoffeln | Spiegelei', 'Hauptgericht'), 30);
  assert.equal(p('Königsberger Klopse | Kapernsauce | Reis | Rote Bete-Salat', '', 'Hauptgericht'), 35);
  assert.equal(p('Entenkeule', 'Orangenjus | Petersilienwurzelpüree | glacierte Karotten', 'Hauptgericht'), 45);
  assert.equal(p('Schweineschnitzel "Wiener Art" |', 'Pommes frites | Zitrone', 'Hauptgericht'), 45);
  assert.ok(p('Ofenkartoffel | überbacken | Cheddar', '', 'Hauptgericht') > p('Ofenkartoffel', '', 'Hauptgericht'));
});

test('protein: Fleisch auf der Pizza zählt anteilig', () => {
  assert.equal(p('Pizza Margherita', '', 'Hauptgericht'), 30);
  assert.ok(p('Pizza "Hawaii"', 'Putenbrust | Ananas', 'Hauptgericht') > p('Pizza Margherita', '', 'Hauptgericht'));
});

test('protein: Suppe, Dessert, Beilage, Getränk eigene Portionsgrößen', () => {
  assert.equal(p('Gemüsesuppe'), 4); // Kategorie wird geraten
  assert.equal(p('Rinderbrühe | Gemüse', '', 'Suppe'), 3); // Brühe ist kein Fleisch
  assert.ok(p('Rindfleischsuppe', '', 'Suppe') > p('Rinderbrühe', '', 'Suppe')); // Fleisch in der Suppe zählt, aber nicht als Steak
  assert.ok(estimateProtein({ name: 'Hühnersuppe', category: 'Suppe', slot: 'Suppe Groß' }) > p('Hühnersuppe', '', 'Suppe'));
  assert.equal(p('Milchreis | Erdbeerragout', '', 'Dessert'), 6); // früher 40 g wegen „Ragout“
  assert.equal(p('Quark | Pfirsich', '', 'Dessert'), 15);
  assert.equal(p('Pommes frites', '', 'Beilage'), 5);
  assert.equal(p('Hähnchenstreifen', '', 'Beilage'), 20); // Topping, kleinere Portion
  assert.equal(p('Holunder-Limonade', '', 'Getränk'), 0);
});

test('protein: Salat nach Gewicht nicht schätzbar, ohne Treffer und Preis null', () => {
  assert.equal(p('Salatbar'), null);
  assert.equal(p('Frische Salate pro kg', '', 'Salat', 6.5), null);
  assert.equal(p('xyz'), null);
});

test('protein: ohne Treffer keine Zahl, auch nicht nach Preis', () => {
  assert.equal(p('xyz', '', undefined, 1), null);
  assert.equal(p('xyz', '', 'Hauptgericht', 5.5), null);
});

test('protein: Treffer über die Beschreibung', () => {
  assert.equal(p('Tagesgericht', 'mit Hähnchen', 'Hauptgericht'), 35);
});

test('protein: jeder Begriff hat einen Proteinwert, Rundung wie angezeigt', () => {
  for (const [re, , kcal, protein] of TERMS) {
    assert.ok(protein === null ? kcal === null : Number.isFinite(protein) && protein >= 0, String(re));
  }
  for (const name of ['Pizza', 'Joghurt | Banane', 'Lachs | Bohnen | Drillinge', 'Currywurst | Pommes', 'Gemüsesuppe']) {
    for (const category of [undefined, 'Hauptgericht', 'Dessert', 'Beilage', 'Snack', 'Suppe']) {
      const v = estimateProtein({ name, category, priceIntern: 4 });
      assert.ok(v === null || (v < 10 ? Number.isInteger(v) : v % 5 === 0), `${name} ${category}: ${v}`);
      assert.equal(estimateKcal({ name, category, priceIntern: 4 }) === null, v === null, `${name} ${category}`);
    }
  }
});
