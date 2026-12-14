import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateKcal } from '../kcal.js';

const k = (name, description = '', category, priceIntern = null) => estimateKcal({ name, description, category, priceIntern });

test('kcal: Baukasten zählt Hauptkomponente, Beilage und Soße zusammen', () => {
  // Komponenten statt eines einzelnen Stichworts: früher 150 bzw. 200, weil nur „Kartoffel“ bzw. „Reis“ zählte
  assert.equal(k('Entenkeule', 'Orangenjus | Petersilienwurzelpüree | glacierte Karotten', 'Hauptgericht'), 1000);
  assert.equal(k('Fleischkäse', 'Bratkartoffeln | Spiegelei', 'Hauptgericht'), 850); // „Käse“ in Fleischkäse ist kein Käse, Spiegelei zählt als Extra
  assert.equal(k('Currywurst | Sauce | Pommes frites', '', 'Hauptgericht'), 950); // Currywurst ist kein Curry-Gericht
  assert.equal(k('Königsberger Klopse | Kapernsauce | Reis | Rote Bete-Salat', '', 'Hauptgericht'), 750);
  // Beilage steht in der Beschreibung
  assert.equal(k('Schweineschnitzel "Wiener Art" |', 'Pommes frites | Zitrone', 'Hauptgericht'), 950);
  assert.ok(k('Hähnchenbrust |', 'Pommes frites | Sauce Choron', 'Hauptgericht') > k('Hähnchenbrust |', '', 'Hauptgericht'));
});

test('kcal: fertige Gerichte, Käse auf der Pizza zählt nicht doppelt', () => {
  assert.equal(k('Pizza Margherita', '', 'Hauptgericht'), 850);
  assert.equal(k('Pizza "Hawaii"', 'Putenbrust | Ananas | Käse', 'Hauptgericht'), 950);
  assert.equal(k('Grünkohleintopf mit Kartoffeln, Zwiebeln und Mettwurst', '', 'Hauptgericht'), 650);
});

test('kcal: Bowl mit Falafel, Nüssen und Käse ist schwerer als eine Gemüse-Bowl', () => {
  const heavy = k('Orientalische Bowl mit Falafel, Auberginencreme, Karotten, Nüssen, Schafskäse und Gurken-Sesamsalat', '', 'Hauptgericht');
  const light = k('Quinoa-Bowl', 'Kürbis | Babyspinat | Cranberries | Vollkornreis', 'Hauptgericht');
  assert.equal(light, 600);
  assert.ok(heavy > light + 200, `${heavy} vs ${light}`);
});

test('kcal: Pasta-Gerichte im Bereich üblicher Nährwerttabellen', () => {
  // Hackfleischsoße zählt trotz „Rind“ in der Beschreibung, Parmesan nur als Streukäse
  assert.equal(k('Spaghetti Bolognese', 'Rind | italienischer Hartkäse', 'Hauptgericht'), 700);
  assert.equal(k('Linguine | Pesto Genovese', 'Grana Padano', 'Hauptgericht'), 750);
  assert.ok(k('Makkaroni', 'Käse-Kräutersauce', 'Hauptgericht') > k('Makkaroni', 'Parmesan', 'Hauptgericht'));
});

test('kcal: Hauptgericht liegt zwischen 400 und 1400', () => {
  assert.equal(k('Sizilianisches Schmorgemüse', '', 'Hauptgericht'), 400);
  assert.ok(k('Pizza Calzone | Bacon | Salami | BBQ-Sauce | Käse | Mayo | Speck', '', 'Hauptgericht') <= 1400);
});

test('kcal: Suppe, Dessert, Beilage, Getränk eigene Portionsgrößen', () => {
  assert.equal(k('Gemüsesuppe'), 100); // Kategorie wird geraten
  assert.equal(k('Rinderbrühe | Gemüse', '', 'Suppe'), 50); // früher 650 wegen „Rind“; Rinderbrühe ist kein Rindfleisch
  assert.ok(k('Tomatencreme Suppe (Groß)', '', 'Suppe') > k('Tomatencreme Suppe (klein)', '', 'Suppe'));
  assert.ok(estimateKcal({ name: 'Tomatencreme Suppe', category: 'Suppe', slot: 'Suppe Groß' }) > k('Tomatencreme Suppe', '', 'Suppe')); // Düsseldorf: Größe nur im Slot
  assert.equal(k('Milchreis | Erdbeerragout', '', 'Dessert'), 300); // früher 600 wegen „Ragout“, „Milchreis“ ist kein Eis
  assert.equal(k('Pommes frites', '', 'Beilage'), 400);
  assert.equal(k('Blattspinat', '', 'Beilage'), 150); // Gemüse-Beilage mit Fett, früher 100
  assert.equal(k('Großer Beilagenteller', '', 'Beilage'), 500);
  assert.equal(k('Smoothie', '', 'Getränk'), 200);
  assert.equal(k('Apfelstrudel', 'Zimtsauce | Sahne', 'Hauptgericht'), 700); // Süßes im Hauptgericht-Slot
});

test('kcal: ohne Treffer und ohne Preis keine Schätzung, Salat nach Gewicht nie', () => {
  assert.equal(k('Salatbar'), null);
  assert.equal(k('Frische Salate pro kg', '', 'Salat', 6.5), null);
  assert.equal(k('xyz'), null);
});

test('kcal: ohne Treffer keine Zahl, auch nicht nach Preis', () => {
  assert.equal(k('xyz', '', undefined, 1), null);
  assert.equal(k('xyz', '', 'Hauptgericht', 5.5), null);
  assert.equal(k('Beilage klein', '', 'Beilage', 1.25), null); // Slot-Name, kein Gericht
  assert.equal(k('Leipziger Allerlei', '', 'Beilage', 0.85), 150);
  assert.equal(k('Mango-Lassi', '', 'Dessert'), 200); // Getränk im Dessert-Slot
});

test('kcal: Ergebnis ist immer ein Vielfaches von 50', () => {
  for (const name of ['Pizza', 'Suppe', 'Currywurst', 'Pasta', 'xyz', 'Joghurt | Banane', 'Lachs | Bohnen | Drillinge']) {
    for (const category of [undefined, 'Hauptgericht', 'Dessert', 'Beilage', 'Snack']) {
      const v = k(name, '', category, 4);
      assert.ok(v === null || v % 50 === 0, `${name} ${category}`);
    }
  }
});

test('kcal: Korrekturen nach KI-Gegenprobe (Gemüse-Beilage, Pho, Spanferkel, „klein“)', () => {
  assert.equal(k('Gebratener Brokkoli', '', 'Beilage'), 150); // 130 auf 50 gerundet (früher 100)
  assert.ok(k('Hanoi | Pho Bo | Reisnudeln | Rindfleisch', '', 'Hauptgericht') < k('Ramen | Schweinebauch', '', 'Hauptgericht'));
  assert.ok(k('Spanferkelbraten | Kloß | Senfjus', '', 'Hauptgericht') <= 750);
  assert.equal(k('Erbseneintopf', '', 'Hauptgericht'), 450);
  assert.equal(k('Erbseneintopf klein', '', 'Hauptgericht'), 250); // 0,6 × 450 = 270, auf 50 gerundet
  assert.ok(k('Pizza Salami', '', 'Hauptgericht') >= 400); // ohne „klein“ bleibt die Untergrenze
});
