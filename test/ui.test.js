// Browser-Tests mit Playwright (nicht Teil der Dependencies, auf dem Entwickler-Rechner/Agent vorinstalliert).
// Die Menü-API wird gemockt, es ist kein Netz zu Upstream nötig. Ohne Playwright werden die Tests übersprungen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const skip = chromium ? false : 'Playwright nicht installiert';

const R = [
  ['DE3B1998-C11A-47BF-9FFB-5BA5329DB44C', 'Frankfurt Betriebsrestaurant'],
  ['97F044E4-1472-4868-BB7A-8C7E832998BF', 'Frankfurt Pavillon'],
  ['3BD2154E-4F22-4909-954D-11DDE5277541', 'Frankfurt Campus Bistro'],
];
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="orange"/></svg>';
const LONG = 'Dazu servieren wir frischen Koriander, Frühlingszwiebeln und ein mariniertes Ei. '.repeat(3);

function menu() {
  // bewusst in falscher Reihenfolge (Bistro zuerst) und mit fallenden kcal, um die Sortierung zu prüfen
  const dishes = [];
  let n = 0;
  for (const [id, name] of [...R].reverse()) {
    for (let i = 0; i < 3; i++, n++) {
      dishes.push({
        key: 'k' + n, restaurantId: id, restaurantName: name,
        name: `Shio-Ramen | Teriyaki-Rindfleisch | Asia-Gemüse | Glasnudeln ${name.split(' ').pop()} ${i}`,
        description: LONG, category: 'Hauptgericht', image: '/img.svg',
        allergens: [{ code: 'Glu', name: 'Gluten' }, { code: 'Aa', name: 'x' }, { code: 'F', name: 'F' }],
        labels: [], kcal: 900 - n * 50, protein: 40, fat: 30, priceIntern: 3.5, priceExtern: 6,
      });
    }
  }
  return { date: '2026-12-09', restaurants: R.map(([id, name]) => ({ id, name, short: name })), errors: [], dishes };
}

let srv, browser;
before(async () => {
  if (!chromium) return;
  srv = await startServer();
  browser = await chromium.launch();
  // Die Kurzanleitung soll die übrigen Tests nicht verdecken: Standard ist „schon gesehen“.
  const neu = browser.newContext.bind(browser);
  browser.newContext = async ({ intro, ...opts } = {}) => {
    const ctx = await neu(opts);
    if (!intro) await ctx.addInitScript(() => localStorage.setItem('swipe-intro', '1'));
    return ctx;
  };
});
after(async () => {
  await browser?.close();
  srv?.stop();
});

async function open(width, height = 800, data = menu, today = '2026-12-09') {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: false });
  const page = await ctx.newPage();
  // „Heute“ fest auf das Datum der Testdaten, sonst hängen Titel und localStorage-Schlüssel vom Testtag ab
  await page.clock.setFixedTime(new Date(`${today}T10:00:00+01:00`));
  await page.route('**/api/menu*', (r) => r.fulfill({ json: data() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  return { page, close: () => ctx.close() };
}

test('kein seitliches Scrollen von 320 bis 1440 px, Buttons rechts', { skip }, async () => {
  for (const w of [320, 360, 390, 430, 768, 1024, 1440]) {
    const { page, close } = await open(w);
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.equal(sw, cw, `Überlauf bei ${w}px`);
    const row = await page.evaluate(() => {
      const r = document.querySelector('.reset-btn').getBoundingClientRect();
      const row = document.querySelector('.topbar-row').getBoundingClientRect();
      return { resetRight: r.right, width: row.right };
    });
    assert.ok(row.width - row.resetRight < 30, `Reset nicht rechts bei ${w}px`);
    await close();
  }
});

test('Tap-Ziele der Kopfzeile sind mindestens 40 px groß', { skip }, async () => {
  const { page, close } = await open(390);
  for (const sel of ['.theme-btn', '.palette-btn', '.game-btn', '.reset-btn']) {
    const b = await page.locator(sel).boundingBox();
    assert.ok(b.width >= 40 && b.height >= 40, sel);
  }
  await close();
});

test('Reihenfolge: Betriebsrestaurant, Pavillon, Campus Bistro (dann nach kcal)', { skip }, async () => {
  const { page, close } = await open(390);
  const order = [];
  for (let i = 0; i < 9; i++) {
    order.push(await page.evaluate(() => document.querySelector('.card.top .badge').textContent));
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(350);
  }
  const rank = (b) => (b.includes('Betrieb') ? 0 : b.includes('Pavillon') ? 1 : 2);
  assert.deepEqual(order.map(rank), [0, 0, 0, 1, 1, 1, 2, 2, 2]);
  // Übersicht: Gruppen in gleicher Reihenfolge
  await page.waitForSelector('#view-summary:not([hidden])');
  const heads = await page.locator('.group-head span:first-child').allTextContents();
  assert.deepEqual(heads, ['Frankfurt Betriebsrestaurant', 'Frankfurt Pavillon', 'Frankfurt Campus Bistro']);
  await close();
});

test('Tipp aufs Bild öffnet es groß, Esc schließt', { skip }, async () => {
  const { page, close } = await open(390);
  const b = await page.locator('.card.top .card-img').boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  assert.ok(await page.locator('.lightbox:not(.detail)').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('.lightbox:not(.detail)').isVisible()));
  await close();
});

test('Tipp auf Beschreibung öffnet Detailansicht mit vollem Text', { skip }, async () => {
  const { page, close } = await open(390);
  await page.locator('.card.top .card-desc').click();
  assert.ok(await page.locator('.detail').isVisible());
  assert.equal((await page.locator('.detail-desc').textContent()).trim(), LONG.trim());
  await page.locator('.detail').click({ position: { x: 5, y: 5 } });
  assert.ok(!(await page.locator('.detail').isVisible()));
  await close();
});

test('Tipp auf die Chips zeigt Allergene und Zusatzstoffe ausgeschrieben', { skip }, async () => {
  const { page, close } = await open(390);
  await page.locator('.card.top .chips').click();
  assert.ok(await page.locator('.detail').isVisible());
  const rows = await page.locator('.detail-allergens dd').allTextContents();
  assert.deepEqual(rows, ['Gluten', 'x', 'F']);
  assert.equal(await page.locator('.detail-allergens dt').first().textContent(), 'Glu');
  await close();
});

test('Tipp irgendwo im Textbereich unter dem Bild öffnet die Detailansicht', { skip }, async () => {
  const { page, close } = await open(390);
  const b = await page.locator('.card.top').boundingBox();
  await page.mouse.click(b.x + b.width - 6, b.y + b.height - 6); // leere Ecke ganz unten rechts
  assert.ok(await page.locator('.detail').isVisible());
  await close();
});

test('Wischen über Bild oder Text öffnet keine Overlays', { skip }, async () => {
  const { page, close } = await open(390);
  const b = await page.locator('.card.top .card-desc').boundingBox();
  await page.mouse.move(b.x + 20, b.y + 5);
  await page.mouse.down();
  await page.mouse.move(b.x + 250, b.y + 5, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.ok(!(await page.locator('.detail').isVisible()));
  await close();
});

test('Kopfzeile zeigt das gewählte Datum, keine Datumseingabe', { skip }, async () => {
  const { page, close } = await open(390);
  assert.equal(await page.locator('input[type=date]').count(), 0);
  assert.match(await page.locator('#day-title').textContent(), /\d{1,2}\. \p{L}+/u);
  await close();
});

test('Fettsack-Modus: nur schwerste Gerichte, Nope zählt als Like, nichts im localStorage', { skip }, async () => {
  const { page, close } = await open(390);
  await page.keyboard.type('fettsack');
  await page.waitForSelector('#fat-banner:not([hidden])');
  assert.match(await page.locator('#progress').textContent(), /1 \/ 5/);
  assert.match(await page.locator('.card.top .chip.kcal').textContent(), /900/);
  assert.match(await page.locator('.card.top .chip.protein').textContent(), /40 g Protein/);
  assert.match(await page.locator('.card.top .chip.fett').textContent(), /30 g Fett/);
  await page.keyboard.press('ArrowLeft'); // Nope -> Like
  await page.waitForTimeout(400);
  assert.match(await page.locator('#progress').textContent(), /2 \/ 5/);
  assert.ok(await page.locator('.fat-toast').isVisible());
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  assert.match(await page.locator('#summary-count').textContent(), /5 von 5/);
  assert.equal(await page.locator('.fav-remove:visible').count(), 0);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('swipe:')).length), 0);
  // beenden: Banner antippen -> normaler Stapel mit allen 9 Gerichten
  await page.locator('#fat-banner').click();
  await page.waitForSelector('.card.top');
  assert.match(await page.locator('#progress').textContent(), /1 \/ 9/);
  await close();
});

test('Fettsack-Modus: kleiner Standort füllt nicht mit Salat, Bowl, Suppe oder Dessert auf', { skip }, async () => {
  const few = () => {
    const m = menu();
    const pick = [['Currywurst | Pommes frites', 'Hauptgericht', 850], ['Gemüse-Bowl', 'Hauptgericht', 600], ['Frische Salate pro kg', 'Salat', 150],
      ['Rinderbrühe', 'Suppe', 650], ['Großer Beilagenteller', 'Beilage', 650], ['Smoothie', 'Getränk', 200], ['Rote Grütze', 'Dessert', 250]];
    m.dishes = pick.map(([name, category, kcal], i) => ({ ...m.dishes[i], name, category, kcal }));
    return m;
  };
  const { page, close } = await open(390, 800, few);
  await page.keyboard.type('fettsack');
  await page.waitForSelector('#fat-banner:not([hidden])');
  assert.match(await page.locator('#progress').textContent(), /1 \/ 1/);
  assert.match(await page.locator('.card.top').textContent(), /Currywurst/);
  await close();
});

test('Nährwerte: unbekanntes Gericht zeigt „Nährwerte unbekannt“ statt keiner Angabe', { skip }, async () => {
  const unknown = () => {
    const m = menu();
    m.dishes = m.dishes.slice(0, 2);
    Object.assign(m.dishes[0], { name: 'Tagesüberraschung', kcal: null, protein: null, fat: null });
    return m;
  };
  const { page, close } = await open(390, 800, unknown);
  // unbekannte kcal sortieren ans Ende: erst das bekannte Gericht
  assert.equal(await page.locator('.card.top .chip.unknown').count(), 0);
  assert.equal(await page.locator('.card.top .chip.fett').count(), 1);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  assert.match(await page.locator('.card.top h2').textContent(), /Tagesüberraschung/);
  assert.equal(await page.locator('.card.top .chip.unknown').textContent(), 'Nährwerte unbekannt');
  assert.equal(await page.locator('.card.top .chip.kcal, .card.top .chip.protein, .card.top .chip.fett').count(), 0);
  await close();
});

test('Fettsack-Modus: nach links gezogene Karte fliegt nach links, kein Sprung nach rechts', { skip }, async () => {
  const { page, close } = await open(390);
  await page.keyboard.type('fettsack');
  await page.waitForSelector('#fat-banner:not([hidden])');
  await page.waitForSelector('.card.top');
  await page.keyboard.press('ArrowLeft');
  const x = await page.evaluate(() => {
    const c = document.querySelector('.card.flying');
    return c ? c.style.transform : '';
  });
  assert.match(x, /translate\(-150vw/);
  await close();
});

test('Fettsack-Modus per 5× Tippen auf das Datum', { skip }, async () => {
  const { page, close } = await open(390);
  for (let i = 0; i < 5; i++) await page.locator('#day-title').click();
  await page.waitForSelector('#fat-banner:not([hidden])');
  await close();
});

test('Fettsack-Modus: Hotdog-Regen läuft, blockiert nichts und verschwindet wieder', { skip }, async () => {
  const { page, close } = await open(390);
  await page.keyboard.type('fettsack');
  await page.waitForSelector('.fat-rain .fat-drop');
  assert.ok((await page.locator('.fat-drop').count()) > 20);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.fat-rain')).pointerEvents), 'none');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await page.keyboard.press('ArrowRight'); // Bedienung funktioniert währenddessen
  await page.waitForTimeout(400);
  assert.match(await page.locator('#progress').textContent(), /2 \/ 5/);
  await page.waitForSelector('.fat-rain', { state: 'detached', timeout: 7000 });
  await close();
});

test('Fettsack-Modus auf dem Handy: 5× Tippen, auch mit „Bewegung reduzieren“', { skip }, async () => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion });
    const page = await ctx.newPage();
    await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
    await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
    await page.goto(srv.base + '/');
    await page.waitForSelector('.card.top');
    for (let i = 0; i < 5; i++) { await page.tap('#day-title'); await page.waitForTimeout(150); }
    await page.waitForSelector('#fat-banner:not([hidden])');
    assert.ok((await page.locator('.fat-drop').count()) > 20, `kein Regen (${reducedMotion})`);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('day-title')).touchAction), 'manipulation');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await ctx.close();
  }
});

test('Übersicht am Ende hat nur „Nochmal swipen“, keinen Rückgängig-Knopf', { skip }, async () => {
  const { page, close } = await open(390);
  for (let i = 0; i < 9; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  assert.equal(await page.locator('#undo-summary-btn').count(), 0);
  assert.ok(await page.locator('#again-btn').isVisible());
  await page.keyboard.press('z'); // Tastenkürzel wirkt in der Übersicht nicht mehr
  await page.waitForTimeout(300);
  assert.ok(await page.locator('#view-summary').isVisible());
  await close();
});

test('Nichts geliked: Vorschläge aus der Umgebung mit Kartenlinks', { skip }, async () => {
  const { page, close } = await open(390);
  for (let i = 0; i < 9; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  const heads = page.locator('.nearby-main');
  assert.ok((await heads.count()) >= 5);
  const names = await page.locator('.nearby-name').allTextContents();
  assert.ok(names.includes('Asiatisch') && names.includes('Döner Kebab'));
  assert.ok((await heads.first().boundingBox()).height >= 40);
  // zugeklappt: Inhalt unsichtbar, nach Tippen sichtbar, nochmal Tippen klappt zu
  const asia = page.locator('.nearby-item:has(.nearby-name:text-is("Asiatisch"))');
  assert.equal(await asia.locator('.nearby-body').isVisible(), false);
  await asia.locator('.nearby-main').click();
  assert.ok(await asia.locator('.nearby-body').isVisible());
  const lokale = await asia.locator('.nearby-lokal strong').allTextContents();
  assert.deepEqual(lokale.map((t) => t.replace(' ↗', '')), ["Aunty Zhong's", 'Mia Nudelhaus']);
  const mia = asia.locator('.nearby-lokal', { hasText: 'Mia Nudelhaus' });
  assert.match(await mia.getAttribute('href'), /^https:\/\/www\.google\.com\/maps\/search\/Mia%20Nudelhaus.*Platz%20der%20Republik/);
  assert.equal(await mia.getAttribute('rel'), 'noopener noreferrer');
  assert.ok((await mia.boundingBox()).height >= 40);
  await asia.locator('.nearby-main').click();
  assert.equal(await asia.locator('.nearby-body').isVisible(), false);
  const sushi = page.locator('.nearby-item:has(.nearby-name:text-is("Sushi"))');
  await sushi.locator('.nearby-main').click();
  const namiya = sushi.locator('.nearby-lokal');
  assert.match(await namiya.textContent(), /Namiya Sushi & Bar.*Esslinger Str\. 8/);
  assert.match(await namiya.getAttribute('href'), /Namiya%20Sushi%20%26%20Bar%20Esslinger%20Str\.%208%2C%20Frankfurt%20am%20Main$/);
  // jede Kategorie hat jetzt mindestens einen Laden
  assert.equal(await page.locator('.nearby-item:not(:has(.nearby-lokal))').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await close();
});

test('Mit Favoriten keine Vorschläge aus der Umgebung', { skip }, async () => {
  const { page, close } = await open(390);
  for (let i = 0; i < 9; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  assert.equal(await page.locator('.nearby').count(), 0);
  await close();
});

// Touch-Geste per CDP: von (x, y0) senkrecht nach y1
async function ziehe(page, x, y0, y1) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', y0);
  for (let i = 1; i <= 8; i++) { await send('touchMove', y0 + ((y1 - y0) * i) / 8); await page.waitForTimeout(16); }
  await send('touchEnd', y1);
}
async function mitTouch(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  await page.evaluate(() => { window.__marke = 1; });
  return { page, ctx };
}

test('Herunterziehen lädt die Seite neu, kurzes Ziehen und Ziehen auf der Karte nicht', { skip }, async () => {
  const { page, ctx } = await mitTouch(390, 844);
  const kopf = await page.locator('#day-title').boundingBox();
  await ziehe(page, 195, kopf.y + 10, kopf.y + 60); // 50 px = 25 px Zug < Schwelle
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__marke), 1);
  const karte = await page.locator('.card.top').boundingBox();
  await ziehe(page, karte.x + karte.width / 2, karte.y + 80, karte.y + 380); // Karte: kein Pull-to-Refresh
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.__marke), 1);
  await ziehe(page, 195, kopf.y + 10, kopf.y + 260); // 250 px = 125 px Zug > Schwelle
  await page.waitForFunction(() => window.__marke === undefined, null, { timeout: 5000 });
  await page.waitForSelector('.card.top');
  await ctx.close();
});

test('Pull-to-Refresh ruht bei offenem Dialog und wenn die Seite nicht oben ist', { skip }, async () => {
  const { page, ctx } = await mitTouch(390, 844);
  await page.locator('#all-btn').tap();
  await page.waitForSelector('#all-sheet:not([hidden])');
  await ziehe(page, 195, 300, 600); // im offenen Dialog wird nicht neu geladen
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.__marke), 1);
  await ctx.close();
});

// ---------- Standort ----------
const DUS_ID = 'E280A2C4-8E36-4E5F-9273-52662C22DD7A';
function menuDus() {
  const dishes = [0, 1, 2].map((i) => ({
    key: 'd' + i, restaurantId: DUS_ID, restaurantName: 'Düsseldorf Betriebsrestaurant', name: `Rindergulasch Düsseldorf ${i}`,
    description: '', category: 'Hauptgericht', image: null, allergens: [], labels: [], kcal: 700 + i, protein: 30, priceIntern: 4.95, priceExtern: 7,
  }));
  return { date: '2026-12-09', location: 'dus', restaurants: [{ id: DUS_ID, name: 'Düsseldorf Betriebsrestaurant', short: 'Betriebsrestaurant' }], errors: [], dishes };
}
async function openLoc(width, { stored, height = 800, geo } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: false, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
  const page = await ctx.newPage();
  const requests = [];
  if (stored) await page.addInitScript((v) => localStorage.setItem('swipe-location', v), stored);
  await page.route('**/api/menu*', (r) => {
    const loc = new URL(r.request().url()).searchParams.get('location');
    requests.push(loc);
    return r.fulfill({ json: loc === 'dus' ? menuDus() : menu() });
  });
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  if (geo) await page.waitForTimeout(400); // Standorterkennung läuft nach dem ersten Laden
  return { page, requests, close: () => ctx.close() };
}

test('Standort: Standard Frankfurt, Wechsel auf Düsseldorf lädt neu und merkt sich die Wahl', { skip }, async () => {
  const { page, requests, close } = await openLoc(390);
  assert.deepEqual(requests, ['ffm']);
  const chip = page.locator('#loc-btn');
  assert.match(await chip.textContent(), /FFM/);
  assert.equal(await chip.getAttribute('aria-label'), 'Standort: Frankfurt. Ändern');
  // steht links neben den Tagen (nicht in der Filterleiste), Tap-Ziel mindestens 40 px
  const [b, day] = [await chip.boundingBox(), await page.locator('.day-btn').first().boundingBox()];
  assert.ok(b.height >= 40 && b.width >= 40, 'Tap-Ziel zu klein');
  assert.ok(b.x < day.x, 'Standort nicht links neben den Tagen');
  assert.equal(await page.locator('#cat-strip #loc-btn').count(), 0);
  // kein Pfeil an Standort und Ernährung
  assert.doesNotMatch(await chip.textContent(), /▾/);
  assert.doesNotMatch(await page.locator('#diet-btn').textContent(), /▾/);
  await chip.click();
  const items = page.locator('#loc-menu .diet-item');
  assert.deepEqual(await items.locator('.diet-item-label').allTextContents(), ['Frankfurt', 'Düsseldorf', 'Hannover']);
  assert.equal(await page.locator('#loc-menu [aria-checked="true"] .diet-item-label').textContent(), 'Frankfurt');
  const box = await page.locator('#loc-menu').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'Menü ragt aus dem Bild');
  await items.nth(1).click();
  await page.waitForFunction(() => document.querySelector('.card.top .card-name')?.textContent.includes('Düsseldorf'));
  assert.deepEqual(requests, ['ffm', 'dus']);
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-location')), 'dus');
  assert.match(await page.locator('#loc-btn').textContent(), /DUS/);
  assert.equal(await page.locator('#loc-btn').getAttribute('aria-label'), 'Standort: Düsseldorf. Ändern');
  assert.equal(await page.locator('#loc-menu').isHidden(), true);
  // Kantinenname ohne Standort-Präfix, kein seitliches Scrollen
  assert.equal((await page.locator('.card.top .badge').textContent()).trim(), 'Betriebsrestaurant');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // nach Neuladen bleibt Düsseldorf
  await page.reload();
  await page.waitForSelector('.card.top');
  assert.equal(requests.at(-1), 'dus');
  assert.match(await page.locator('#loc-btn').textContent(), /DUS/);
  assert.equal(await page.locator('#loc-btn').getAttribute('aria-label'), 'Standort: Düsseldorf. Ändern');
  await close();
});

test('Standort-Menü: Esc schließt, Pfeiltasten swipen nicht im Hintergrund, Wahl derselben Stadt lädt nicht neu', { skip }, async () => {
  const { page, requests, close } = await openLoc(390);
  const progress = await page.locator('#progress').textContent();
  await page.locator('#loc-btn').click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#loc-menu').isHidden(), true);
  assert.equal(await page.locator('#progress').textContent(), progress);
  await page.locator('#loc-btn').click();
  await page.locator('#loc-menu [aria-checked="true"]').click();
  assert.deepEqual(requests, ['ffm']);
  await close();
});

test('Standort: gespeicherte Wahl und ungültiger Wert; Vorschläge ohne Frankfurter Läden in Düsseldorf', { skip }, async () => {
  const bad = await openLoc(390, { stored: 'mars' });
  assert.deepEqual(bad.requests, ['ffm']);
  await bad.close();
  const { page, requests, close } = await openLoc(390, { stored: 'dus' });
  assert.deepEqual(requests, ['dus']);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(350); }
  await page.waitForSelector('#view-summary:not([hidden])');
  assert.ok((await page.locator('.nearby-main').count()) >= 5);
  await page.locator('.nearby-item:has(.nearby-name:text-is("Asiatisch")) .nearby-main').click();
  assert.equal(await page.locator('.nearby-lokal').count(), 0, 'Frankfurter Läden in Düsseldorf');
  const href = await page.locator('.nearby-item:has(.nearby-name:text-is("Asiatisch")) .nearby-map').getAttribute('href');
  assert.match(href, /D%C3%BCsseldorf$/);
  assert.doesNotMatch(href, /Frankfurt|Platz%20der%20Republik/);
  await close();
});

test('Standort-Chip: kein Überlauf und Menü sichtbar von 320 bis 1024 px', { skip }, async () => {
  for (const w of [320, 360, 390, 1024]) {
    const { page, close } = await openLoc(w, { stored: 'dus' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Überlauf bei ${w}px`);
    await page.locator('#loc-btn').click();
    const box = await page.locator('#loc-menu').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= w && box.y + box.height <= 800, `Menü außerhalb bei ${w}px`);
    await close();
  }
});

test('Standort-Erkennung: nächste Kantine beim ersten Besuch, sonst Frankfurt, manuelle Wahl gewinnt', { skip }, async () => {
  // in Düsseldorf: erst Frankfurt, dann automatisch Düsseldorf, nichts gespeichert
  const a = await openLoc(390, { geo: { latitude: 51.23, longitude: 6.78 } });
  await a.page.waitForFunction(() => document.querySelector('#loc-btn').textContent.includes('DUS'));
  assert.equal(a.requests.at(-1), 'dus');
  assert.equal(await a.page.evaluate(() => localStorage.getItem('swipe-location')), null);
  await a.close();
  // Hamburg ist weiter als 100 km von beiden entfernt: Standard Frankfurt
  const b = await openLoc(390, { geo: { latitude: 53.55, longitude: 10.0 } });
  assert.deepEqual(b.requests, ['ffm']);
  await b.close();
  // Standort verweigert (keine Berechtigung): Frankfurt, manuell umstellbar
  const c = await openLoc(390);
  assert.deepEqual(c.requests, ['ffm']);
  await c.page.locator('#loc-btn').click();
  await c.page.locator('#loc-menu .diet-item').nth(1).click();
  await c.page.waitForFunction(() => document.querySelector('#loc-btn').textContent.includes('DUS'));
  assert.equal(c.requests.at(-1), 'dus');
  await c.close();
  // gespeicherte manuelle Wahl (Frankfurt) schlägt die Erkennung in Düsseldorf
  const d = await openLoc(390, { stored: 'ffm', geo: { latitude: 51.23, longitude: 6.78 } });
  assert.deepEqual(d.requests, ['ffm']);
  assert.match(await d.page.locator('#loc-btn').textContent(), /FFM/);
  await d.close();
});

// ---------- Qualitäts-Checks (Tap-Größe, Fokus, Lazy-Loading) ----------
test('Filter-Chips sind mindestens 40 px hoch, Fokus in den Menüs ist sichtbar, Übersicht lädt Bilder lazy', { skip }, async () => {
  const { page, close } = await open(390);
  for (const sel of ['#all-btn', '#diet-btn', '#cat-btn']) {
    const b = await page.locator(sel).first().boundingBox();
    assert.ok(b.height >= 40, `${sel} nur ${b.height}px hoch`);
  }
  for (const btn of ['#diet-btn', '#cat-btn', '#loc-btn']) {
    await page.locator(btn).focus();
    await page.keyboard.press('Enter'); // per Tastatur geöffnet: nur dann gilt :focus-visible
    const f = await page.evaluate(() => {
      const cs = getComputedStyle(document.activeElement);
      return { cls: document.activeElement.className, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
    });
    assert.match(f.cls, /diet-item/, `${btn}: Fokus nicht im Menü`);
    assert.ok(f.style !== 'none' && f.width >= 2, `${btn}: Fokusrahmen fehlt (${f.style} ${f.width}px)`);
    await page.keyboard.press('Escape');
  }
  await page.locator('#all-btn').click();
  await page.waitForSelector('.tile-img img');
  const modes = await page.locator('.tile-img img').evaluateAll((l) => l.map((i) => i.loading));
  assert.ok(modes.length > 0 && modes.every((m) => m === 'lazy'), 'Kachelbilder nicht lazy');
  const topImg = await page.locator('.card.top .card-img img').evaluate((i) => i.loading);
  assert.notEqual(topImg, 'lazy', 'oberste Karte darf nicht lazy laden');
  await close();
});

test('Kategorien: Dropdown mit Mehrfachauswahl, Standard nur Hauptgerichte', { skip }, async () => {
  const { page, close } = await open(390);
  const m = menu();
  m.dishes[0].category = 'Suppe';
  await page.route('**/api/menu*', (r) => r.fulfill({ json: m }));
  await page.reload();
  await page.waitForSelector('.card.top');
  const btn = page.locator('#cat-btn');
  assert.match(await btn.textContent(), /^Hauptgerichte$/);
  assert.equal(await page.locator('#cat-strip .cat-btn').count(), 3); // Alle, Ernährung, Kategorien
  await btn.click();
  const checked = page.locator('#cat-menu [aria-checked="true"] .diet-item-label');
  assert.deepEqual(await checked.allTextContents(), ['Hauptgerichte']);
  const unchecked = page.locator('#cat-menu [aria-checked="false"]');
  assert.ok(await unchecked.count() > 0, 'keine weitere Kategorie');
  await unchecked.first().click();
  assert.equal(await page.locator('#cat-menu').isHidden(), false, 'Menü schließt nach Mehrfachauswahl');
  assert.equal(await page.locator('#cat-menu [aria-checked="true"]').count(), 2);
  assert.match(await btn.textContent(), /2 Kategorien/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('swipe-filter')).length), 2);
  // die letzte aktive Kategorie bleibt an
  await page.locator('#cat-menu [aria-checked="true"]').first().click();
  await page.locator('#cat-menu [aria-checked="true"]').first().click();
  assert.equal(await page.locator('#cat-menu [aria-checked="true"]').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#cat-menu').isHidden(), true);
  await close();
});

test('Kategorien: Menü bleibt offen, wenn die Filterleiste überläuft (360 px, Pescetarisch) und passt im Querformat', { skip }, async () => {
  const { page, close } = await open(360, 740);
  const m = menu();
  const cats = ['Suppe', 'Salat', 'Beilage', 'Dessert', 'Snack', 'Getränk'];
  cats.forEach((c, i) => { m.dishes[i].category = c; });
  await page.route('**/api/menu*', (r) => r.fulfill({ json: m }));
  await page.evaluate(() => localStorage.setItem('swipe-diet', 'alles'));
  await page.reload();
  await page.waitForSelector('.card.top');
  const btn = page.locator('#cat-btn');
  await btn.click();
  const items = page.locator('#cat-menu .diet-item');
  // mehrere Kategorien nacheinander: das Menü darf nach keinem Tippen zugehen
  for (let i = 1; i <= 4; i++) {
    await items.nth(i).click();
    assert.equal(await page.locator('#cat-menu').isHidden(), false, `Menü nach Tippen ${i} geschlossen`);
  }
  assert.equal(await page.locator('#cat-menu [aria-checked="true"]').count(), 5);
  const b = await btn.boundingBox();
  const mb = await page.locator('#cat-menu').boundingBox();
  assert.ok(Math.abs(mb.y - (b.y + b.height + 6)) <= 1, 'Menü sitzt nicht unter dem Knopf');
  assert.ok(mb.x >= 0 && mb.x + mb.width <= 360, 'Menü ragt aus dem Bild');
  // Querformat: Menü bleibt komplett im Bild (scrollt bei Bedarf)
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 740, height: 360 });
  await btn.click();
  const lb = await page.locator('#cat-menu').boundingBox();
  assert.ok(lb.y >= 0 && lb.y + lb.height <= 360, `Menü ragt im Querformat aus dem Bild (${lb.y}…${lb.y + lb.height})`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'seitliches Scrollen');
  await close();
});

test('Kategorien: abgewählte Zeile ist nicht grau (nur der Haken zeigt den Zustand)', { skip }, async () => {
  const { page, close } = await open(390);
  const m = menu();
  m.dishes[0].category = 'Suppe';
  await page.route('**/api/menu*', (r) => r.fulfill({ json: m }));
  await page.reload();
  await page.waitForSelector('.card.top');
  await page.locator('#cat-btn').click();
  const bg = (i) => page.locator('#cat-menu .diet-item').nth(i).evaluate((e) => getComputedStyle(e).backgroundColor);
  const clear = 'rgba(0, 0, 0, 0)';
  await page.locator('#cat-menu .diet-item').nth(1).click(); // Suppe an
  await page.mouse.move(5, 5);
  assert.equal(await bg(1), clear, 'angehakte Zeile grau');
  await page.locator('#cat-menu .diet-item').nth(1).click(); // Suppe wieder ab
  await page.mouse.move(5, 5);
  assert.equal(await page.locator('#cat-menu .diet-item').nth(1).getAttribute('aria-checked'), 'false');
  assert.equal(await bg(1), clear, 'abgewählte Zeile bleibt grau');
  assert.equal(await bg(0), clear);
  await close();
});

test('Design schaltet System → Hell → Dunkel reihum, Farbthema getrennt davon', { skip }, async () => {
  const { page, close } = await open(390);
  const root = (a) => page.evaluate((n) => document.documentElement.dataset[n] || null, a);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const stored = () => page.evaluate(() => localStorage.getItem('swipe-theme'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  assert.equal(await stored(), null, 'Standard: System');
  assert.equal(await root('theme'), 'dark', 'System folgt dem Gerät (dunkel)');
  await page.click('#theme-btn');
  assert.equal(await root('theme'), 'light');
  assert.equal(await stored(), 'light');
  await page.click('#theme-btn');
  assert.equal(await root('theme'), 'dark');
  assert.equal(await stored(), 'dark');
  await page.click('#theme-btn');
  assert.equal(await stored(), null, 'dritter Tipp: zurück zu System');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 2000 });
  assert.equal(await root('theme'), 'light', 'System folgt Änderungen des Geräts');
  const t0 = await root('theme');
  // Farbthema wählen, Hell/Dunkel bleibt
  const bgClassic = await bg();
  await page.click('#palette-btn');
  assert.equal(await page.locator('#palette-menu .diet-item').count(), 4);
  // Vorschaupunkte zeigen die echten Farben der Palette im aktuellen Hell/Dunkel: Vergleich mit <html>, das die Palette wirklich trägt
  const swatchColors = () => page.evaluate(() => {
    const root = document.documentElement;
    const px = (v) => { const d = document.createElement('i'); d.style.background = v; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
    const keep = root.dataset.palette;
    const res = [...document.querySelectorAll('#palette-menu .palette-swatch')].map((sw) => {
      const got = [...sw.children].map((i) => getComputedStyle(i).backgroundColor);
      if (sw.dataset.palette === 'classic') delete root.dataset.palette; else root.dataset.palette = sw.dataset.palette;
      const rs = getComputedStyle(root);
      const want = ['--accent', '--surface', '--bg'].map((v) => px(rs.getPropertyValue(v).trim()));
      return { id: sw.dataset.palette, got, want };
    });
    if (keep) root.dataset.palette = keep; else delete root.dataset.palette;
    return res;
  });
  const sw1 = await swatchColors();
  assert.equal(sw1.length, 4);
  for (const s of sw1) assert.deepEqual(s.got, s.want, `Swatch ${s.id}`);
  assert.equal(new Set(sw1.map((s) => s.got.join())).size, 4, 'Swatches unterscheiden sich');
  await page.click('#palette-menu .diet-item:nth-child(2)');
  assert.equal(await root('palette'), 'nordic');
  assert.equal(await root('theme'), t0);
  assert.notEqual(await bg(), bgClassic);
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-palette')), 'nordic');
  await page.click('#theme-btn'); // System → Hell
  assert.equal(await root('palette'), 'nordic');
  await page.emulateMedia({ colorScheme: 'dark' });
  // bleibt nach Neuladen, ohne Aufblitzen (gesetzt vor dem ersten Zeichnen)
  await page.reload();
  assert.equal(await root('palette'), 'nordic');
  assert.equal(await root('theme'), 'light', 'feste Wahl Hell gilt trotz dunklem System');
  // Klassisch entfernt die Wahl wieder; Esc schließt das Menü
  await page.click('#palette-btn');
  await page.click('#palette-menu .diet-item:nth-child(1)');
  assert.equal(await root('palette'), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-palette')), null);
  await page.click('#palette-btn');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#palette-menu').isHidden(), true);
  const o = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth);
  assert.ok(o, 'seitliches Scrollen');
  await close();
});

test('Datumstitel ist nirgends abgeschnitten (320 bis 430 px)', { skip }, async () => {
  // Längste Titel: zweistelliger Tag mit „Sept.“ bzw. Do./Mi. mit zweistelligem Tag
  for (const day of ['2026-09-30', '2026-12-10', '2026-02-25']) {
    for (const w of [320, 360, 390, 430]) {
      const { page, close } = await open(w, 800, menu, day);
      const title = await page.locator('#day-title').textContent();
      assert.match(title, /^Heute · /);
      const cut = await page.evaluate(() => { const t = document.getElementById('day-title'); return t.scrollWidth > t.clientWidth; });
      assert.equal(cut, false, `Titel abgeschnitten bei ${w}px: ${title}`);
      await close();
    }
  }
});

test('Detail über der Übersicht: Esc schließt nur das Detail, Pfeiltasten swipen nicht im Hintergrund', { skip }, async () => {
  const { page, close } = await open(390);
  const progress = await page.locator('#progress').textContent();
  await page.locator('.card.top .card-desc').click();
  assert.ok(await page.locator('.detail').isVisible());
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('#progress').textContent(), progress, 'Pfeil swipt hinter dem Detail');
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('.detail').isVisible()));
  await page.locator('#all-btn').click();
  await page.locator('.tile-body').first().click();
  assert.ok(await page.locator('.detail').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('.detail').isVisible()));
  assert.ok(await page.locator('#all-sheet').isVisible(), 'Esc schließt die Übersicht gleich mit');
  await close();
});

test('Übersicht: Kachel-Text ist per Tastatur erreichbar und öffnet das Detail, Fokus kehrt zurück', { skip }, async () => {
  const { page, close } = await open(390);
  await page.locator('#all-btn').click();
  const body = page.locator('.tile-body').first();
  await body.focus();
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('.detail').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(!(await page.locator('.detail').isVisible()));
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('tile-body')), true);
  await close();
});

// ---------- Nope / Wischen auf dem Handy (Regressionstests) ----------
const topKey = (page) => page.evaluate(() => document.querySelector('.card.top').dataset.key);
const storedDecisions = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('swipe:2026-12-09') || '{"decisions":{}}').decisions);
// Zieht die oberste Karte um dx Pixel waagerecht; die Maus bleibt gedrückt, bis up() aufgerufen wird.
async function dragCard(page, dx) {
  const b = await page.locator('.card.top').boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 10 });
  return { up: () => page.mouse.up() };
}

test('Wischen nach links speichert Nope und zeigt die nächste Karte', { skip }, async () => {
  const { page, close } = await open(390, 844);
  const key = await topKey(page);
  const d = await dragCard(page, -150);
  await d.up();
  await page.waitForTimeout(600);
  assert.equal((await storedDecisions(page))[key], 'dislike');
  assert.equal(await page.textContent('#progress'), '2 / 9');
  assert.notEqual(await topKey(page), key);
  await close();
});

test('Zwei schnelle Nope-Tipps: jede Karte fliegt bis zum Ende, keine verschwindet mitten im Flug', { skip }, async () => {
  const { page, close } = await open(390, 844);
  // Merkt sich, ob eine Karte ihr eigenes Flug-Ende (transform) hatte, bevor sie aus dem DOM verschwindet.
  await page.evaluate(() => {
    window.__fly = { ownEnd: new WeakSet(), removed: [] };
    document.addEventListener('transitionend', (e) => {
      const c = e.target.closest?.('.card');
      if (c && c.classList.contains('flying') && e.target === c && e.propertyName === 'transform') window.__fly.ownEnd.add(c);
    }, true);
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.removedNodes) if (n.classList?.contains('flying')) window.__fly.removed.push(window.__fly.ownEnd.has(n));
    }).observe(document.getElementById('stack'), { childList: true });
  });
  await page.click('#nope-btn');
  await page.waitForTimeout(40);
  await page.click('#nope-btn'); // die eben nachgerückte Karte blendet gerade ihren Text ein
  await page.waitForTimeout(800);
  const removed = await page.evaluate(() => window.__fly.removed);
  assert.equal(removed.length, 2, 'beide Karten sollten wegfliegen');
  assert.ok(removed.every(Boolean), 'eine Karte wurde mitten im Flug entfernt');
  assert.equal(await page.textContent('#progress'), '3 / 9');
  await close();
});

test('Ziehen mit dem Finger, dann ✓ per Taste: die Taste zählt, das Loslassen entscheidet nicht noch einmal', { skip }, async () => {
  const { page, close } = await open(390, 844);
  const key = await topKey(page);
  const d = await dragCard(page, -150);
  await page.keyboard.press('ArrowRight');
  await d.up();
  await page.waitForTimeout(700);
  assert.equal((await storedDecisions(page))[key], 'like');
  assert.equal(await page.textContent('#progress'), '2 / 9');
  await close();
});

test('Touch-Tipp aufs Bild und auf den Text öffnet die Ansicht, und sie schließt nicht sofort wieder', { skip }, async () => {
  // Mit Touch: der Klick nach dem Loslassen landet auf dem gerade geöffneten Overlay (bei der Maus nicht).
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  await page.tap('.card.top .card-img');
  await page.waitForTimeout(250);
  assert.ok(await page.locator('.lightbox:not(.detail)').isVisible(), 'Bild wurde nicht groß angezeigt');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.tap('.card.top .card-desc');
  await page.waitForTimeout(250);
  assert.ok(await page.locator('.lightbox.detail').isVisible(), 'Detailansicht wurde nicht angezeigt');
  await ctx.close();
});

test('Querformat auf dem Handy: Karte und Knöpfe passen ohne Scrollen auf den Schirm', { skip }, async () => {
  for (const [w, h] of [[844, 390], [740, 360], [568, 320]]) {
    const { page, close } = await open(w, h);
    const r = await page.evaluate(() => {
      const b = (sel) => document.querySelector(sel).getBoundingClientRect();
      const n = b('#nope-btn');
      const hit = document.elementFromPoint(n.x + n.width / 2, n.y + n.height / 2);
      return {
        bottom: Math.max(b('#like-btn').bottom, b('#nope-btn').bottom, b('#undo-btn').bottom),
        vh: innerHeight,
        hitIsNope: hit === document.getElementById('nope-btn'),
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        sh: document.documentElement.scrollHeight,
      };
    });
    assert.ok(r.bottom <= r.vh, `${w}×${h}: Knöpfe unter dem Schirm: ${r.bottom} > ${r.vh}`);
    assert.ok(r.hitIsNope, `${w}×${h}: Nope-Knopf wird von anderem Element überdeckt`);
    assert.equal(r.sw, r.cw, `${w}×${h}: seitlicher Überlauf`);
    assert.ok(r.sh <= r.vh, `${w}×${h}: Seite scrollt senkrecht (${r.sh} > ${r.vh})`);
    await close();
  }
});

test('Abgebrochener Tipp: ein späterer click ohne neuen Tipp öffnet nichts', { skip }, async () => {
  const { page, close } = await open(390, 844);
  await page.evaluate(() => {
    const card = document.querySelector('.card.top'), img = card.querySelector('.card-img');
    const ev = (t) => new PointerEvent(t, { bubbles: true, pointerId: 7, button: 0, clientX: 100, clientY: 100 });
    img.dispatchEvent(ev('pointerdown'));
    card.dispatchEvent(ev('pointerup')); // Tipp, aber der click bleibt aus
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('.card.top').click());
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.lightbox:not([hidden])').count(), 0, 'alter Tipp hat noch ein Overlay geöffnet');
  await close();
});

test('Kurzanleitung: kommt beim ersten Besuch genau einmal und blockiert das Swipen im Hintergrund', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, intro: true });
  const page = await ctx.newPage();
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  assert.ok(await page.locator('#intro').isVisible(), 'Kurzanleitung fehlt beim ersten Besuch');
  assert.equal(await page.evaluate(() => localStorage.getItem('swipe-intro')), '1');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.textContent('#progress'), '1 / 9', 'Pfeiltaste hat im Hintergrund gewischt');
  await page.click('#intro-ok');
  assert.ok(!(await page.locator('#intro').isVisible()));
  assert.ok((await page.locator('.burst .burst-item').count()) >= 20, 'keine Essens-Explosion nach „Los geht\'s“');
  await page.waitForTimeout(2300);
  assert.equal(await page.locator('.burst').count(), 0, 'Explosion bleibt im DOM');
  await page.reload();
  await page.waitForSelector('.card.top');
  assert.ok(!(await page.locator('#intro').isVisible()), 'Kurzanleitung kam ein zweites Mal');
  await ctx.close();
});

test('Kantinen-API antwortet nicht: Meldung statt „keine Gerichte“', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cases = [
    [(r) => r.fulfill({ status: 502, json: { error: 'Upstream nicht erreichbar' } }), /antwortet nicht/],
    [(r) => r.fulfill({ json: { ...menu(), dishes: [], errors: R.map(([restaurantId, restaurantName]) => ({ restaurantId, restaurantName })) } }), /antwortet nicht/],
    [(r) => r.fulfill({ json: { ...menu(), dishes: [] } }), /keine Gerichte/], // normaler leerer Tag bleibt, wie er war
  ];
  for (const [handler, title] of cases) {
    await page.unrouteAll();
    await page.route('**/api/menu*', handler);
    await page.goto(srv.base + '/');
    await page.waitForSelector('#view-empty:not([hidden])');
    assert.match(await page.textContent('#empty-title'), title);
  }
  // auch im Fettsack-Modus kein „nichts Fettiges“, wenn die API ausfällt
  await page.unrouteAll();
  await page.route('**/api/menu*', (r) => r.fulfill({ status: 502, json: {} }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('#view-empty:not([hidden])');
  await page.keyboard.type('fettsack');
  assert.match(await page.textContent('#empty-title'), /antwortet nicht/);
  await ctx.close();
});

test('Nährwerte: KI-Schätzung ist im Tooltip als KI gekennzeichnet', { skip }, async () => {
  const ki = () => {
    const m = menu();
    m.dishes = m.dishes.slice(0, 1);
    Object.assign(m.dishes[0], { kcal: 620, protein: 28, fat: 22, nutritionSource: 'ki' });
    return m;
  };
  const { page, close } = await open(390, 800, ki);
  assert.match(await page.locator('.card.top .chip.kcal').getAttribute('title'), /KI-Modell/);
  assert.match(await page.locator('.card.top .chip.fett').getAttribute('title'), /KI-Modell/);
  assert.equal(await page.locator('.card.top .chip.ki').textContent(), 'KI');
  assert.equal(await page.locator('.card.top .chip.ki').getAttribute('aria-label'), 'Nährwerte von einer KI geschätzt');
  await close();
});

test('Tipp auf die Chips erklärt das KI-Zeichen, bei Baukasten-Gerichten gibt es die Erklärung nicht', { skip }, async () => {
  const ki = () => {
    const m = menu();
    m.dishes = m.dishes.slice(0, 1);
    Object.assign(m.dishes[0], { kcal: 620, protein: 28, fat: 22, nutritionSource: 'ki' });
    return m;
  };
  const a = await open(390, 800, ki);
  await a.page.locator('.card.top .chips').click();
  assert.equal(await a.page.locator('.detail-ki dt').textContent(), 'KI');
  assert.match(await a.page.locator('.detail-ki dd').textContent(), /KI-generierte Schätzung/);
  assert.deepEqual(await a.page.locator('.detail-allergens dd').allTextContents(), ['Gluten', 'x', 'F']); // Allergene bleiben
  await a.close();
  const b = await open(390);
  await b.page.locator('.card.top .chips').click();
  assert.equal(await b.page.locator('.detail-ki').count(), 0);
  await b.close();
});

test('Nährwerte: Baukasten-Gericht hat kein KI-Zeichen', { skip }, async () => {
  const { page, close } = await open(390);
  assert.equal(await page.locator('.card.top .chip.ki').count(), 0);
  await close();
});

test('Tablett-Rush: „mahlzeit“ startet, Tasten wirken nicht im Hintergrund, Esc pausiert, dann schließt es', { skip }, async () => {
  const { page, close } = await open(390);
  await page.keyboard.type('mahlzeit');
  await page.waitForSelector('.game');
  await page.click('.game-go');
  await page.waitForSelector('.game-panel', { state: 'hidden' });
  for (const k of ['ArrowRight', 'ArrowLeft', 'z', 'Backspace', ' ', 'Enter']) await page.keyboard.press(k);
  await page.keyboard.type('fettsack'); // darf den Fettsack-Modus im Hintergrund nicht umschalten
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.game-panel:not([hidden])');
  assert.match(await page.locator('.game-title').textContent(), /Pause/);
  assert.ok(await page.locator('.game').isVisible()); // Esc pausiert nur
  await page.click('.game-go'); // Weiter
  await page.waitForSelector('.game-panel', { state: 'hidden' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.game', { state: 'detached' });
  assert.match(await page.locator('#progress').textContent(), /^1 \//); // nichts wurde im Hintergrund bewertet
  assert.equal(await page.locator('#fat-banner').isHidden(), true);
  await close();
});

// Mit GAME_SHOTS=<Ordner> legt der Lauf Screenshots zum Ansehen ab (sonst nichts).
const shot = (page, run, what) => process.env.GAME_SHOTS ? page.screenshot({ path: `${process.env.GAME_SHOTS}/game-${run.name.replace(/\W+/g, '_')}-${what}.png` }) : null;

// Matrix: Handy hoch (hell/dunkel, auch mit „Bewegung reduzieren“) und Desktop. Jeweils: 🎮 öffnen, spielen, pausieren, Spielende, schließen.
const GAME_RUNS = [
  { name: 'Handy 390×844 hell', viewport: { width: 390, height: 844 }, touch: true, scheme: 'light' },
  { name: 'Handy 360×740 dunkel', viewport: { width: 360, height: 740 }, touch: true, scheme: 'dark' },
  { name: 'Handy 360×740 hell, Bewegung reduziert', viewport: { width: 360, height: 740 }, touch: true, scheme: 'light', reducedMotion: 'reduce' },
  { name: 'Desktop 1280×800 hell', viewport: { width: 1280, height: 800 }, touch: false, scheme: 'light' },
  { name: 'Desktop 1280×800 dunkel', viewport: { width: 1280, height: 800 }, touch: false, scheme: 'dark' },
];
for (const run of GAME_RUNS) {
  test(`Tablett-Rush komplett: ${run.name}`, { skip }, async () => {
    const ctx = await browser.newContext({ viewport: run.viewport, hasTouch: run.touch, isMobile: run.touch, colorScheme: run.scheme, reducedMotion: run.reducedMotion || 'no-preference' });
    await ctx.addInitScript(() => localStorage.setItem('swipe-intro', '1'));
    const page = await ctx.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); // fängt auch CSP-Verstöße
    await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
    await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
    await page.goto(srv.base + '/');
    await page.waitForSelector('.card.top');
    const click = (sel) => (run.touch ? page.tap(sel) : page.click(sel));
    const after = (sel) => (run.touch ? page.dispatchEvent(sel, 'click') : page.click(sel)); // nach der CDP-Wischgeste: siehe unten
    const noScroll = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `seitlich scrollbar: ${what}`);

    // 1. per 🎮 öffnen
    const gb = await page.locator('#game-btn').boundingBox();
    assert.ok(gb.width >= 40 && gb.height >= 40, '🎮-Knopf zu klein');
    await click('#game-btn');
    await page.waitForSelector('.game');
    assert.equal(await page.locator('.game').getAttribute('data-still'), run.reducedMotion ? '1' : '0');
    const box = await page.locator('.game-canvas').boundingBox();
    assert.ok(box.height > box.width, 'Spielfeld nicht hochkant');
    assert.ok(box.width <= run.viewport.width);
    for (const sel of ['.game-close', '.game-go', '.game-exit', '.game-icon.game-pause']) {
      const b = await page.locator(sel).boundingBox().catch(() => null);
      if (b) assert.ok(b.width >= 40 && b.height >= 40, `${sel} zu klein (${run.name})`);
    }
    await shot(page, run, 'start');

    // 2. echtes Spiel mit Countdown, steuern, pausieren
    await click('.game-go');
    await page.waitForSelector('.game-panel', { state: 'hidden' });
    await page.waitForTimeout(3300); // Countdown 3 · 2 · 1
    if (run.touch) {
      const cdp = await ctx.newCDPSession(page);
      const y = box.y + box.height - 90;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width - 40, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(box.x + 30, box.y + box.height - 90);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 30, box.y + box.height - 90, { steps: 6 });
      await page.mouse.up();
      await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(250); await page.keyboard.up('ArrowLeft');
    }
    await noScroll('im Spiel');
    // Nach der synthetischen CDP-Wischgeste erzeugt Chromium für den nächsten Tipp keinen Click (Pointer-Ereignisse kommen an): Click direkt auslösen.
    await after('.game-pause'); // früh pausieren: mit echtem Zufall kann das Spiel sonst von selbst enden
    await page.waitForSelector('.game-panel:not([hidden])');
    assert.match(await page.locator('.game-title').textContent(), /Pause/);
    await after('.game-go');
    await page.waitForSelector('.game-panel', { state: 'hidden' });
    await shot(page, run, 'play');

    // 3. Spielende (mit Testnaht: ein Leben, Essen fällt immer an dieselbe Stelle) und Bestenliste
    await after('.game-close');
    await page.waitForSelector('.game', { state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'game-btn', 'Fokus kehrt nicht zum 🎮-Knopf zurück');
    await page.evaluate(async () => {
      localStorage.removeItem('swipe-game-top'); localStorage.removeItem('swipe-game-best');
      const g = await import('/game.js');
      g.startGame({ lives: 1, rng: () => 0.3, countdown: false });
    });
    await page.waitForSelector('.game');
    await after('.game-go');
    await page.waitForSelector('.game-title:has-text("Feierabend")', { timeout: 15000 });
    assert.equal(await page.locator('.game-stats').isVisible(), true);
    await shot(page, run, 'over');
    const panelBox = await page.locator('.game-panel-box').boundingBox();
    assert.ok(panelBox.y >= 0 && panelBox.y + panelBox.height <= run.viewport.height, 'Ergebnis-Fenster ragt aus dem Bild');
    assert.ok(await page.evaluate(() => /^\d+$/.test(localStorage.getItem('swipe-game-best') ?? 'x')));
    assert.ok(await page.evaluate(() => Array.isArray(JSON.parse(localStorage.getItem('swipe-game-top') ?? '[]'))));
    await noScroll('Spielende');
    await after('.game-exit');
    await page.waitForSelector('.game', { state: 'detached' });
    assert.deepEqual(problems, [], 'Konsolenfehler: ' + problems.join(' | '));
    await ctx.close();
  });
}

test('Tablett-Rush: wechselnde Kennzahlen lassen die Leiste nicht wachsen, das Spielfeld springt nicht', { skip }, async () => {
  for (const width of [320, 360, 390, 1280]) {
    const { page, close } = await open(width, 740);
    await page.click('#game-btn');
    await page.waitForSelector('.game');
    const m = () => page.evaluate(() => {
      const c = document.querySelector('.game-canvas').getBoundingClientRect(), h = document.querySelector('.game-hud').getBoundingClientRect();
      return JSON.stringify({ top: Math.round(c.top), h: Math.round(c.height), w: Math.round(c.width), hud: Math.round(h.height) });
    });
    const before = await m();
    await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      q('.game-score').textContent = '99999'; q('.game-combo').textContent = 'Combo 99 · ×4'; q('.game-combo').classList.add('hot');
      q('.game-best').textContent = '🏆 99999'; q('.game-lives').textContent = '🖤🖤🖤';
      const nm = document.createElement('span'); nm.className = 'game-lvname'; nm.textContent = ' · Michelin-Wahnsinn';
      q('.game-level').replaceChildren('Stufe 6', nm);
    });
    assert.equal(await m(), before, `Leiste oder Spielfeld verschiebt sich bei ${width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await close();
  }
});

test('Tablett-Rush: Wischen nach unten im Spiel löst kein Neuladen (Pull-to-Refresh) aus', { skip }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => localStorage.setItem('swipe-intro', '1'));
  const page = await ctx.newPage();
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  await page.tap('#game-btn');
  await page.waitForSelector('.game');
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 140 }] });
  for (let y = 160; y <= 460; y += 40) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] });
  await page.waitForTimeout(150);
  const shown = await page.evaluate(() => { const p = document.querySelector('.ptr'); return p ? getComputedStyle(p).opacity : '0'; });
  assert.equal(Number(shown), 0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400);
  assert.ok(await page.locator('.game').isVisible()); // Seite wurde nicht neu geladen
  await ctx.close();
});

test('Tablett-Rush ist hochkant: schmale Spalte am Desktop, Pause mit Hinweis am Handy im Querformat', { skip }, async () => {
  const { page, close } = await open(1280, 800);
  await page.keyboard.type('mahlzeit');
  await page.waitForSelector('.game');
  const box = await page.locator('.game-canvas').boundingBox();
  assert.ok(box.height > box.width, `Spielfeld nicht hochkant: ${box.width}x${box.height}`);
  await close();
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => localStorage.setItem('swipe-intro', '1'));
  const p = await ctx.newPage();
  await p.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await p.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await p.goto(srv.base + '/');
  await p.waitForSelector('.card.top');
  await p.keyboard.type('mahlzeit');
  await p.waitForSelector('.game');
  await p.evaluate(() => document.querySelector('.game-go').click()); // der Hinweis verdeckt den Knopf bewusst
  await p.waitForTimeout(500);
  assert.ok(await p.locator('.game-rotate').isVisible());
  await p.waitForTimeout(3000); // es fällt nichts, kein Leben geht verloren
  assert.equal((await p.locator('.game-lives').textContent()).includes('🖤'), false);
  await ctx.close();
});

test('Untätigkeit: nach einigen Sekunden poppt Like oder Nope als Hinweis auf, Eingabe bricht ihn ab', { skip }, async () => {
  const { page, close } = await open(390);
  await page.waitForSelector('#view-swipe[data-hint]', { timeout: 12000 });
  const side = await page.getAttribute('#view-swipe', 'data-hint');
  assert.ok(['like', 'nope'].includes(side));
  assert.ok(Number(await page.locator(`.card.top .stamp.${side}`).evaluate((e) => getComputedStyle(e).opacity)) > 0);
  assert.ok((await page.evaluate(() => document.getAnimations().length)) > 0, 'Knopf und Karte bewegen sich');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'kein seitliches Scrollen beim Hinweis');
  await page.mouse.move(50, 50); // Eingabe: Hinweis weg, Stempel zurückgesetzt, noch nichts bewertet
  assert.equal(await page.getAttribute('#view-swipe', 'data-hint'), null);
  assert.equal(Number(await page.locator('.card.top .stamp.like').evaluate((e) => getComputedStyle(e).opacity)), 0);
  assert.equal(Number(await page.locator('.card.top .stamp.nope').evaluate((e) => getComputedStyle(e).opacity)), 0);
  assert.match(await page.locator('#progress').textContent(), /1 \/ 9/);
  await close();
});

test('Untätigkeit: kein Hinweis, solange die Detailansicht offen ist', { skip }, async () => {
  const { page, close } = await open(390);
  await page.locator('.card.top .chips').click();
  assert.ok(await page.locator('.detail').isVisible());
  await page.waitForTimeout(9500);
  assert.equal(await page.getAttribute('#view-swipe', 'data-hint'), null);
  await close();
});

// Neigungs-Effekt: Touch-Kontext mit Lagesensor-Ereignissen von Hand
async function openTouch(init) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => localStorage.setItem('swipe-intro', '1'));
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00+01:00'));
  await page.route('**/api/menu*', (r) => r.fulfill({ json: menu() }));
  await page.route('**/img.svg', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  await page.goto(srv.base + '/');
  await page.waitForSelector('.card.top');
  return { page, close: () => ctx.close() };
}
const tilt = (page, gamma, beta) => page.evaluate(([g, b]) => window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: g, beta: b })), [gamma, beta]);
const imgShift = (page) => page.locator('.card.top .card-img img').evaluate((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return { a: m.a, e: m.e }; });

test('Neigung: Bild verschiebt sich gegen die Neigung, bleibt im Rand, kein seitliches Scrollen', { skip }, async () => {
  // Chromium im Handy-Modus kennt requestPermission ebenfalls: wie iOS erst nach einer Berührung freischalten
  const { page, close } = await openTouch(() => { DeviceOrientationEvent.requestPermission = async () => 'granted'; });
  await page.touchscreen.tap(200, 40);
  await page.waitForFunction(() => document.querySelector('.card.top'));
  await page.waitForTimeout(300); // requestPermission antwortet asynchron
  await tilt(page, 0, 60); // Ausgangslage
  await page.waitForSelector('body.tilt');
  await tilt(page, 20, 60); // nach rechts gekippt: Bild nach links
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.card.top .card-img img')).transform).e < -8, null, { timeout: 10000 });
  const m = await imgShift(page);
  assert.ok(m.e < -3 && m.e >= -10.5, `Verschiebung ${m.e}`);
  assert.ok(Math.abs(m.a - 1.12) < 0.01, 'Bild ist vergrößert');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await tilt(page, -20, 60); // zurück und darüber hinaus: Gegenrichtung
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.card.top .card-img img')).transform).e > 0, null, { timeout: 10000 });
  await close();
});

test('Neigung: ohne Sensorwerte (Desktop) und ohne Touch gibt es keinen Effekt', { skip }, async () => {
  const a = await openTouch();
  await a.page.evaluate(() => window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: null, beta: null })));
  assert.equal(await a.page.evaluate(() => document.body.classList.contains('tilt')), false);
  await a.close();
  const b = await open(390); // Maus, kein Touch
  await b.page.evaluate(() => window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 10, beta: 50 })));
  assert.equal(await b.page.evaluate(() => document.body.classList.contains('tilt')), false);
  await b.close();
});

test('Neigung: iOS fragt erst nach der ersten Berührung um Erlaubnis', { skip }, async () => {
  const { page, close } = await openTouch(() => {
    window.__perm = 0;
    DeviceOrientationEvent.requestPermission = async () => { window.__perm++; return 'granted'; };
  });
  assert.equal(await page.evaluate(() => window.__perm), 0, 'nicht beim Laden');
  await tilt(page, 5, 60);
  assert.equal(await page.evaluate(() => document.body.classList.contains('tilt')), false, 'ohne Erlaubnis kein Effekt');
  await page.touchscreen.tap(200, 40);
  await page.waitForFunction(() => window.__perm === 1);
  await tilt(page, 0, 60);
  await page.waitForSelector('body.tilt');
  await close();
});
