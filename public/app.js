// Kantinen-Swipe – Vanilla JS, kein Framework.
import { nearbyFor, nearbyUrl, lokalUrl } from './nearby.js';
import './pull-refresh.js';
import { rpc, config, votePayload, roundPayload, asked, setEnabled } from './supa.js';

const SWIPE_THRESHOLD = 100; // px
const VELOCITY_THRESHOLD = 0.5; // px/ms
const VISIBLE_CARDS = 3;
const STORAGE_PREFIX = 'swipe:';
// Statischer Modus: Menü-Snapshots liegen als data/menu-<standort>-YYYY-MM-DD.json neben der Seite (siehe build-static.js).
const STATIC = document.documentElement.dataset.mode === 'static';

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const $ = (id) => document.getElementById(id);

const els = {
  dayStrip: $('day-strip'),
  reset: $('reset-btn'),
  views: {
    loading: $('view-loading'),
    error: $('view-error'),
    empty: $('view-empty'),
    swipe: $('view-swipe'),
    summary: $('view-summary'),
  },
  errorText: $('error-text'),
  retry: $('retry-btn'),
  warn: $('warn'),
  stack: $('stack'),
  like: $('like-btn'),
  nope: $('nope-btn'),
  undo: $('undo-btn'),
  progress: $('progress'),
  summaryList: $('summary-list'),
  summaryCount: $('summary-count'),
  again: $('again-btn'),
  confirm: $('confirm'),
  confirmText: $('confirm-text'),
  confirmYes: $('confirm-yes'),
  confirmNo: $('confirm-no'),
  snapshotNote: $('snapshot-note'),
  catStrip: $('cat-strip'),
  emptyTitle: $('empty-title'),
  emptyText: $('empty-text'),
};
// Kategorien (vom Server je Gericht geliefert). Standardfilter: nur Hauptgerichte.
const CATEGORIES = ['Hauptgericht', 'Suppe', 'Salat', 'Beilage', 'Dessert', 'Snack', 'Getränk'];
const CATEGORY_PLURAL = { Hauptgericht: 'Hauptgerichte', Suppe: 'Suppen', Salat: 'Salate', Beilage: 'Beilagen', Dessert: 'Desserts', Snack: 'Snacks', Getränk: 'Getränke' };
// Dativ Plural für „3 von 5 … geliked“
const CATEGORY_DATIVE = { Hauptgericht: 'Hauptgerichten', Suppe: 'Suppen', Salat: 'Salaten', Beilage: 'Beilagen', Dessert: 'Desserts', Snack: 'Snacks', Getränk: 'Getränken' };
// Ernährung: jede Stufe schließt die strengeren ein (vegan ⊂ vegetarisch ⊂ pescetarisch ⊂ alles).
// diet/dietGuess kommen vom Server (diet.js); fehlt diet (alter Snapshot), zählt das Gericht nur bei „Alles“.
const DIETS = {
  alles: { icon: '🍽️', label: 'Alles', hint: 'keine Einschränkung', adj: '', allow: null },
  pescetarisch: { icon: '🐟', label: 'Pescetarisch', hint: 'vegetarisch oder mit Fisch', adj: 'pescetarischen', allow: ['vegan', 'vegetarisch', 'fisch'] },
  vegetarisch: { icon: '🥕', label: 'Vegetarisch', hint: 'ohne Fleisch und Fisch', adj: 'vegetarischen', allow: ['vegan', 'vegetarisch'] },
  vegan: { icon: '🌱', label: 'Vegan', hint: 'rein pflanzlich', adj: 'veganen', allow: ['vegan'] },
};
const DIET_KEY = 'swipe-diet';
function loadDiet() {
  try {
    const d = localStorage.getItem(DIET_KEY);
    return d && DIETS[d] ? d : 'alles';
  } catch {
    return 'alles';
  }
}
const dietOk = (d) => !DIETS[state.diet].allow || DIETS[state.diet].allow.includes(d.diet);

// ---------- Standort ----------
// Muss zu locations.js passen. Standort wählbar statt per GPS: wer zu Hause ist oder woanders arbeitet, will trotzdem „seine“ Kantine sehen.
const LOCATIONS = [
  { id: 'ffm', name: 'Frankfurt', short: 'FFM', lat: 50.1109, lon: 8.6821 },
  { id: 'dus', name: 'Düsseldorf', short: 'DUS', lat: 51.2277, lon: 6.7735 },
  { id: 'han', name: 'Hannover', short: 'HAN', lat: 52.3759, lon: 9.7320 },
];
const LOCATION_KEY = 'swipe-location';
// Gespeichert wird nur die manuelle Wahl. Ohne sie gilt Frankfurt, bis die Standorterkennung (unten) etwas anderes findet.
function storedLocation() {
  try {
    const l = localStorage.getItem(LOCATION_KEY);
    return LOCATIONS.some((x) => x.id === l) ? l : null;
  } catch {
    return null;
  }
}
function loadLocation() {
  return storedLocation() || LOCATIONS[0].id;
}
const MAX_DISTANCE_KM = 100; // weiter weg von jeder Kantine: Standard Frankfurt
function nearestLocation(lat, lon) {
  const rad = Math.PI / 180;
  const km = (l) => {
    const a = Math.sin(((l.lat - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(l.lat * rad) * Math.sin(((l.lon - lon) * rad) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
  };
  const best = LOCATIONS.reduce((b, l) => (km(l) < km(b) ? l : b));
  return km(best) <= MAX_DISTANCE_KM ? best.id : LOCATIONS[0].id;
}
// Erster Besuch ohne manuelle Wahl: Browser nach dem Standort fragen. Die Koordinaten bleiben im Gerät, es wird nichts gesendet.
// Abgelehnt, nicht verfügbar oder zu langsam: es bleibt bei Frankfurt. Eine manuelle Wahl hat immer Vorrang.
function detectLocation() {
  if (storedLocation() || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const id = nearestLocation(coords.latitude, coords.longitude);
      if (storedLocation() || id === state.location) return; // inzwischen manuell gewählt oder schon richtig
      state.location = id;
      renderLocBtn();
      load();
    },
    () => {},
    { timeout: 8000, maximumAge: 60 * 60 * 1000, enableHighAccuracy: false }
  );
}
const locationOf = (id) => LOCATIONS.find((x) => x.id === id) || LOCATIONS[0];
const locationName = (id) => locationOf(id).name;
// „Frankfurt Pavillon“ -> „Pavillon“: der Standort steht ohnehin im Standort-Chip
const shortName = (n) => n.replace(/^(Frankfurt|Düsseldorf|Hannover) /, '');

const DEFAULT_FILTER = ['Hauptgericht'];
const FILTER_KEY = 'swipe-filter';
const categoryOf = (d) => d.category || 'Hauptgericht';
function loadFilter() {
  try {
    const f = JSON.parse(localStorage.getItem(FILTER_KEY));
    if (Array.isArray(f)) {
      const valid = f.filter((c) => CATEGORIES.includes(c));
      if (valid.length) return valid;
    }
  } catch { /* ohne Speicher: Standard */ }
  return [...DEFAULT_FILTER];
}
function saveFilter() {
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(state.filter)); } catch { /* egal */ }
}
let snapshot = null; // { generatedAt, dates: [] } im statischen Modus

const state = {
  date: null,
  menu: null,
  allDishes: [], // alle Gerichte des Tages, nach kcal sortiert
  dishes: [], // davon die, die zu Kategorie- und Ernährungsfilter passen (Stapel, Fortschritt und Übersicht beziehen sich darauf)
  filter: loadFilter(),
  diet: loadDiet(),
  location: loadLocation(),
  fat: false, // Easter Egg „Fettsack-Modus“: nur im Speicher, nie in localStorage
  decisions: {}, // key -> 'like' | 'dislike' (Einfügereihenfolge = Verlauf für Undo)
  view: null,
  loadToken: 0,
};

// ---------- Datum ----------
function todayBerlin() {
  // en-CA formatiert als YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function toISO(dt) {
  return dt.toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const dt = parseISO(iso);
  dt.setUTCDate(dt.getUTCDate() + n);
  return toISO(dt);
}
function isValidISO(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseISO(s)) && toISO(parseISO(s)) === s;
}

const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const longDate = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
// Titel in der Kopfzeile: kurz, damit er neben den drei Knöpfen auch bei 320 px nicht abgeschnitten wird
const shortDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function buildDayStrip() {
  const today = todayBerlin();
  const dow = parseISO(today).getUTCDay(); // 0 = So
  const monday = addDays(today, -((dow + 6) % 7));
  els.dayStrip.textContent = '';
  for (let w = 0; w < 2; w++) {
    if (w === 1) {
      const sep = document.createElement('span');
      sep.className = 'day-sep';
      sep.setAttribute('aria-hidden', 'true');
      els.dayStrip.append(sep);
    }
    for (let i = 0; i < 5; i++) {
      const iso = addDays(monday, w * 7 + i);
      const dt = parseISO(iso);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-btn' + (iso === today ? ' today' : '');
      btn.dataset.date = iso;
      btn.setAttribute('aria-label', longDate.format(dt) + (iso === today ? ' (heute)' : ''));
      btn.innerHTML = `<span class="dow">${DOW[dt.getUTCDay()]}</span><span class="dom">${dt.getUTCDate()}.</span>`;
      btn.addEventListener('click', () => selectDate(iso));
      els.dayStrip.append(btn);
    }
  }
}

function syncDateUI() {
  const t = $('day-title');
  if (t && isValidISO(state.date)) {
    const d = shortDate.format(parseISO(state.date));
    t.title = longDate.format(parseISO(state.date));
    t.textContent = state.date === todayBerlin() ? `Heute · ${d}` : d;
  }
  for (const b of els.dayStrip.querySelectorAll('.day-btn')) {
    b.setAttribute('aria-pressed', String(b.dataset.date === state.date));
  }
  const active = els.dayStrip.querySelector('[aria-pressed="true"]');
  if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// ---------- Persistenz ----------
function loadDecisions(date) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + date);
    const obj = raw ? JSON.parse(raw) : null;
    return obj && typeof obj.decisions === 'object' && obj.decisions ? obj.decisions : {};
  } catch {
    return {};
  }
}
function saveDecisions() {
  if (state.fat) return; // Fettsack-Bewertungen sind Spaß und überschreiben keine echten
  try {
    if (Object.keys(state.decisions).length === 0) localStorage.removeItem(STORAGE_PREFIX + state.date);
    else {
      const votes = voteIds(state.date);
      localStorage.setItem(STORAGE_PREFIX + state.date, JSON.stringify({ decisions: state.decisions, ...(Object.keys(votes).length ? { votes } : {}) }));
    }
  } catch {
    /* z. B. privater Modus – dann eben ohne Persistenz */
  }
}

// ---------- Anonyme Statistik (supa.js, nur wenn eingerichtet) ----------
// Zu jeder gesendeten Bewertung kommt eine zufällige ID aus der Datenbank zurück. Sie steht als `votes` im selben
// localStorage-Eintrag wie die Bewertungen, damit Rückgängig, Zurücksetzen und „aus Favoriten entfernen“ die Zählung korrigieren.
const votePending = new Map(); // 'datum|key' -> Promise<id | null>, solange die Antwort noch aussteht
function voteIds(date) {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_PREFIX + date))?.votes;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function setVoteId(date, key, id) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + date);
    if (!raw) return; // Tag inzwischen zurückgesetzt
    const obj = JSON.parse(raw);
    const votes = { ...(obj.votes || {}) };
    if (id) votes[key] = id;
    else delete votes[key];
    if (Object.keys(votes).length) obj.votes = votes;
    else delete obj.votes;
    localStorage.setItem(STORAGE_PREFIX + date, JSON.stringify(obj));
  } catch { /* egal */ }
}
function statRetract(date, key) {
  const k = `${date}|${key}`;
  const p = votePending.get(k);
  if (p) {
    votePending.delete(k);
    p.then((id) => id && rpc('undo_vote', { p_id: id }, { read: true }));
    return;
  }
  const id = voteIds(date)[key];
  if (!id) return;
  setVoteId(date, key, null);
  rpc('undo_vote', { p_id: id }, { read: true }); // Löschen geht auch nach dem Abschalten noch
}
function statVote(dish, verdict) {
  if (state.fat) return; // Fettsack-Bewertungen zählen nicht
  const date = state.date, k = `${date}|${dish.key}`;
  statRetract(date, dish.key);
  const body = votePayload(dish, { date, location: state.location, verdict });
  if (!body) return;
  const p = rpc('submit_vote', body).then((id) => (typeof id === 'string' ? id : null));
  votePending.set(k, p);
  p.then((id) => {
    if (votePending.get(k) !== p) return; // inzwischen zurückgenommen
    votePending.delete(k);
    if (id) setVoteId(date, dish.key, id);
  });
}

// ---------- Sortierung: wenig Kalorien zuerst ----------
// Gerichte ohne Schätzung (z. B. Salatbar) ans Ende; Gleichstand nach Name, dann Key (stabil).
function kcalOf(d) {
  return typeof d.kcal === 'number' ? d.kcal : Infinity;
}
// Feste Reihenfolge der Kantinen: Betriebsrestaurant (Kantine), Pavillon, Campus Bistro.
const RESTAURANT_ORDER = ['DE3B1998-C11A-47BF-9FFB-5BA5329DB44C', '97F044E4-1472-4868-BB7A-8C7E832998BF', '3BD2154E-4F22-4909-954D-11DDE5277541', 'E280A2C4-8E36-4E5F-9273-52662C22DD7A'];
function restRank(id) {
  const i = RESTAURANT_ORDER.indexOf(id);
  return i < 0 ? RESTAURANT_ORDER.length : i;
}
function byKcal(a, b) {
  return kcalOf(a) - kcalOf(b) || a.name.localeCompare(b.name, 'de') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}
function byRestaurant(a, b) {
  return restRank(a.restaurantId) - restRank(b.restaurantId) || byKcal(a, b);
}

// ---------- Laden ----------
async function selectDate(iso) {
  if (!isValidISO(iso)) return;
  state.date = iso;
  if (location.hash.slice(1) !== iso) history.replaceState(null, '', '#' + iso);
  syncDateUI();
  await load();
}

async function load() {
  const token = ++state.loadToken;
  const date = state.date;
  const location = state.location;
  show('loading');
  try {
    let menu;
    if (STATIC) {
      if (!snapshot) snapshot = await (await fetch('data/index.json')).json();
      const dates = snapshot.locations ? snapshot.locations[location] || [] : snapshot.dates;
      menu = dates.includes(date)
        ? await (await fetch(`data/menu-${location}-${date}.json`)).json()
        : { date, restaurants: [], dishes: [], errors: [], notInSnapshot: true, unavailable: !!snapshot.unavailable?.[location]?.includes(date) };
    } else {
      const res = await fetch(`/api/menu?date=${encodeURIComponent(date)}&location=${encodeURIComponent(location)}`);
      // 502/504: unser Server läuft, aber die Kantinen-API antwortet nicht
      if (res.status === 502 || res.status === 504) menu = { date, restaurants: [], dishes: [], errors: [], unavailable: true };
      else if (!res.ok) throw new Error(`Server antwortet mit ${res.status}`);
      else menu = await res.json();
    }
    if (token !== state.loadToken) return; // inzwischen anderes Datum oder anderer Standort gewählt
    if (STATIC) showSnapshotNote(menu);
    state.menu = menu;
    state.allDishes = [...menu.dishes].sort(byRestaurant);
    applyFilter();
    state.decisions = state.fat ? {} : loadDecisions(date);
    render();
  } catch (err) {
    if (token !== state.loadToken) return;
    console.warn('Menü konnte nicht geladen werden:', err);
    els.errorText.textContent = 'Die Gerichte konnten nicht geladen werden. Bitte prüfe die Verbindung.';
    show('error');
  }
}

function showSnapshotNote(menu) {
  const stamp = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
    .format(new Date(snapshot.generatedAt));
  els.snapshotNote.hidden = false;
  els.snapshotNote.textContent = menu.unavailable
    ? `Kantine nicht erreichbar · Stand ${stamp} Uhr`
    : menu.notInSnapshot
    ? `Für diesen Tag ist kein Speiseplan im Snapshot (Stand ${stamp}).`
    : `Stand ${stamp} Uhr · inoffiziell, ohne Gewähr`;
}

// ---------- Filter ----------
const FAT_COUNT = 5;
const FAT_MIN_KCAL = 650; // darunter ist nichts Fettiges: kleine Standorte füllen sonst mit Salat, Bowls und Dessert auf
const FAT_CATEGORIES = new Set(['Hauptgericht', 'Snack']); // kein Beilagenteller, keine Suppe, kein Smoothie
// Fettsack-Modus: unabhängig von Kategorie- und Ernährungsfilter die kalorienreichsten Gerichte, die schwersten zuerst.
function fatDishes() {
  return state.allDishes
    .filter((d) => typeof d.kcal === 'number' && d.kcal >= FAT_MIN_KCAL && FAT_CATEGORIES.has(categoryOf(d)))
    .sort((a, b) => b.kcal - a.kcal || a.name.localeCompare(b.name, 'de') || (a.key < b.key ? -1 : 1))
    .slice(0, FAT_COUNT);
}

function applyFilter() {
  if (state.fat) {
    state.dishes = fatDishes();
    return renderCatStrip();
  }
  const on = new Set(state.filter);
  state.dishes = state.allDishes.filter((d) => on.has(categoryOf(d)) && dietOk(d));
  renderCatStrip();
}

let catCounts = {};
let stripRebuilding = false;
function renderCatStrip() {
  const counts = {};
  for (const d of state.allDishes) if (dietOk(d)) counts[categoryOf(d)] = (counts[categoryOf(d)] || 0) + 1;
  const scrollLeft = els.catStrip.scrollLeft;
  stripRebuilding = true;
  els.catStrip.textContent = '';
  // „Alle“: öffnet die ungefilterte Tagesübersicht als Kacheln
  const all = el('button', 'cat-btn all-btn');
  all.type = 'button';
  all.id = 'all-btn';
  all.disabled = state.allDishes.length === 0;
  all.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg>';
  all.append(el('span', null, 'Alle'), el('span', 'cat-count', String(state.allDishes.length)));
  all.setAttribute('aria-label', `Alle ${state.allDishes.length} Gerichte des Tages als Übersicht anzeigen`);
  all.addEventListener('click', openAllSheet);
  // Ernährung: öffnet ein kleines Auswahlmenü
  const cur = DIETS[state.diet];
  const diet = el('button', 'cat-btn diet-btn');
  diet.type = 'button';
  diet.id = 'diet-btn';
  diet.setAttribute('aria-haspopup', 'menu');
  diet.setAttribute('aria-expanded', 'false');
  diet.setAttribute('aria-pressed', String(state.diet !== 'alles'));
  diet.setAttribute('aria-label', `Ernährung: ${cur.label}. Ändern`);
  diet.append(el('span', 'diet-icon', cur.icon), el('span', null, state.diet === 'alles' ? 'Ernährung' : cur.label));
  diet.addEventListener('click', () => (dietMenu.hidden ? openDietMenu(diet) : closeDietMenu()));
  els.catStrip.append(all, el('span', 'cat-sep'), diet, el('span', 'cat-sep'));
  const cat = el('button', 'cat-btn diet-btn');
  cat.type = 'button';
  cat.id = 'cat-btn';
  cat.setAttribute('aria-haspopup', 'menu');
  cat.setAttribute('aria-expanded', String(!catMenu.hidden));
  cat.setAttribute('aria-pressed', String(state.filter.length !== 1 || state.filter[0] !== DEFAULT_FILTER[0]));
  const catLabel = state.filter.length === 1 ? CATEGORY_PLURAL[state.filter[0]] : `${state.filter.length} Kategorien`;
  cat.setAttribute('aria-label', `Kategorien: ${state.filter.map((c) => CATEGORY_PLURAL[c]).join(', ')}. Ändern`);
  cat.append(el('span', null, catLabel));
  cat.addEventListener('click', () => (catMenu.hidden ? openCatMenu(cat) : closeCatMenu()));
  els.catStrip.append(cat);
  catCounts = counts;
  els.catStrip.scrollLeft = scrollLeft;
  // das durch den Neuaufbau ausgelöste Scroll-Ereignis darf kein Menü schließen
  setTimeout(() => { stripRebuilding = false; }, 100);
  updateStripFade();
}

// Verlauf am rechten Rand, solange die Filterleiste weiter nach rechts läuft: zeigt, dass es daneben noch mehr Filter gibt.
function updateStripFade() {
  const s = els.catStrip;
  s.classList.toggle('more', s.scrollWidth - s.clientWidth - s.scrollLeft > 4);
}
els.catStrip.addEventListener('scroll', updateStripFade, { passive: true });
window.addEventListener('resize', updateStripFade);
// Menüs hängen am Knopf: scrollt die Leiste von Hand, schließen sie
els.catStrip.addEventListener('scroll', () => {
  if (stripRebuilding) return;
  closeDietMenu();
  closeCatMenu();
  closeLocMenu();
}, { passive: true });

function toggleCategory(c) {
  if (state.filter.includes(c)) {
    if (state.filter.length === 1) return; // mindestens eine Kategorie bleibt an
    state.filter = state.filter.filter((x) => x !== c);
  } else {
    state.filter = CATEGORIES.filter((x) => x === c || state.filter.includes(x));
  }
  saveFilter();
  applyFilter();
  if (state.menu) render();
  if (!catMenu.hidden) {
    fillCatMenu();
    positionCatMenu();
  }
}

// ---------- Views ----------
function show(name) {
  state.view = name;
  for (const [k, el] of Object.entries(els.views)) el.hidden = k !== name;
}

function remaining() {
  return state.dishes.filter((d) => !state.decisions[d.key]);
}
function decidedKeys() {
  const known = new Set(state.dishes.map((d) => d.key));
  return Object.keys(state.decisions).filter((k) => known.has(k));
}

function render() {
  if (!state.menu) return;
  // Kantinen-API ausgefallen (alle Bistros mit Fehler): das sagen statt „Wochenende, Feiertag …“
  if (state.allDishes.length === 0 && (state.menu.unavailable || state.menu.errors?.length)) {
    els.emptyTitle.textContent = 'Der Server der Kantine antwortet nicht.';
    els.emptyText.textContent = 'Der Speiseplan ist gerade nicht abrufbar. Später noch einmal probieren.';
    return show('empty');
  }
  if (state.dishes.length === 0 && state.fat) {
    els.emptyTitle.textContent = 'Heute gibt es nichts Fettiges.';
    els.emptyText.textContent = 'Selbst der Fettsack muss mal verzichten. Anderen Tag probieren?';
    return show('empty');
  }
  if (state.dishes.length === 0) {
    const others = state.allDishes.length > 0;
    const adj = DIETS[state.diet].adj;
    els.emptyTitle.textContent = others
      ? `Keine ${adj ? adj + ' ' : ''}${state.filter.map((c) => CATEGORY_PLURAL[c]).join(' / ')} an diesem Tag.`
      : 'Für diesen Tag gibt es keine Gerichte.';
    els.emptyText.textContent = others
      ? `Oben ${adj ? 'die Ernährung oder ' : ''}weitere Kategorien ändern, um mehr zu sehen.`
      : 'Wochenende, Feiertag oder der Plan ist noch nicht veröffentlicht.';
    return show('empty');
  }

  const errs = state.menu.errors || [];
  els.warn.hidden = errs.length === 0;
  if (errs.length) {
    els.warn.textContent = `Nicht erreichbar: ${errs.map((e) => shortName(e.restaurantName)).join(', ')}. Die übrigen Bistros werden angezeigt.`;
  }

  if (remaining().length === 0) {
    renderSummary();
    show('summary');
  } else {
    show('swipe');
    renderStack();
  }
}

// ---------- Karten ----------
function priceText(p) {
  return typeof p === 'number' ? euro.format(p) : '';
}

function labelClass(name) {
  const n = name.toLowerCase();
  if (n.startsWith('vegan')) return 'vegan';
  if (n.startsWith('vegetar')) return 'veg';
  if (n.startsWith('scharf')) return 'hot';
  return '';
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function chips(dish, { withLabels = true } = {}) {
  const wrap = el('div', 'chips');
  const ESTIMATE = 'Grobe Schätzung anhand des Gerichtnamens (±30 %), keine Herstellerangabe';
  const ESTIMATE_KI = 'Schätzung eines KI-Modells anhand des Gerichtnamens, ungenau (±30 % oder mehr), keine Herstellerangabe';
  const nutrients = [
    ['kcal', 'kcal', dish.kcal, ' kcal', 'Kilokalorien'],
    ['protein', 'protein', dish.protein, ' g Protein', 'Gramm Protein'],
    ['fat', 'fett', dish.fat, ' g Fett', 'Gramm Fett'],
  ];
  for (const [, cls, v, unit, spoken] of nutrients) {
    if (typeof v !== 'number') continue;
    const c = el('span', `chip ${cls}`, `≈ ${v.toLocaleString('de-DE')}${unit}`);
    c.title = dish.nutritionSource === 'ki' ? ESTIMATE_KI : ESTIMATE;
    c.setAttribute('aria-label', `etwa ${v} ${spoken}, geschätzt`);
    wrap.append(c);
  }
  // Werte von einem KI-Modell (nur Gerichte, die der Baukasten nicht kannte): sichtbar kennzeichnen, auch ohne Hover.
  if (dish.nutritionSource === 'ki' && nutrients.some(([, , v]) => typeof v === 'number')) {
    const ki = el('span', 'chip ki', 'KI');
    ki.title = ESTIMATE_KI;
    ki.setAttribute('aria-label', 'Nährwerte von einer KI geschätzt');
    wrap.append(ki);
  }
  // Kein Begriff erkannt (oder Salat nach Gewicht): sagen, dass es keine Schätzung gibt, statt still nichts zu zeigen.
  if (nutrients.every(([key]) => dish[key] == null)) {
    const u = el('span', 'chip unknown', 'Nährwerte unbekannt');
    u.title = 'Für dieses Gericht lässt sich nichts schätzen: kein bekannter Bestandteil im Namen, oder es wird nach Gewicht verkauft';
    wrap.append(u);
  }
  if (withLabels) {
    for (const l of dish.labels) wrap.append(el('span', `chip label ${labelClass(l)}`.trim(), l));
    // Ernährung, soweit nicht schon als Label der Kantine da
    const labelled = dish.labels.some((l) => labelClass(l) === 'vegan' || labelClass(l) === 'veg');
    if (dish.diet === 'fisch') wrap.append(el('span', 'chip label fish', 'Fisch'));
    else if (!labelled && dish.diet === 'vegan') wrap.append(el('span', 'chip label vegan', 'Vegan'));
    else if (!labelled && dish.diet === 'vegetarisch' && !dish.dietGuess) wrap.append(el('span', 'chip label veg', 'Vegetarisch'));
    else if (!labelled && dish.diet === 'vegetarisch' && dish.dietGuess) {
      const g = el('span', 'chip label guess', 'vermutl. vegetarisch');
      g.title = 'Nicht von der Kantine markiert. Kein Fleisch oder Fisch im Namen gefunden, ohne Gewähr (z. B. Gelatine).';
      wrap.append(g);
    }
  }
  for (const a of dish.allergens) {
    const c = el('span', 'chip allergen', a.code);
    c.title = a.name;
    c.setAttribute('aria-label', a.name);
    wrap.append(c);
  }
  return wrap;
}

// lazy: für Bilder, die beim Öffnen nicht im Bild sind (Übersichts-Kacheln, Favoritenliste)
function imageInto(container, src, alt, lazy = false) {
  const ph = () => {
    container.textContent = '';
    container.append(el('div', 'placeholder', '🍽️'));
  };
  if (!src) return ph();
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  img.draggable = false;
  img.decoding = 'async';
  if (lazy) img.loading = 'lazy';
  img.addEventListener('error', ph, { once: true });
  container.append(img);
}

function buildCard(dish) {
  const card = el('article', 'card');
  card.dataset.key = dish.key;
  card.setAttribute('aria-label', dish.name);

  const imgWrap = el('div', 'card-img');
  imageInto(imgWrap, dish.image, dish.name);
  const cat = categoryOf(dish);
  imgWrap.append(el('span', 'badge', shortName(dish.restaurantName) + (cat === 'Hauptgericht' ? '' : ` · ${cat}`)));
  card.append(imgWrap);

  const like = el('div', 'stamp like', 'LIKE');
  const nope = el('div', 'stamp nope', 'NOPE');
  card.append(like, nope);

  const body = el('div', 'card-body');
  const head = el('div', 'card-head');
  head.append(el('h2', 'card-name', dish.name));
  const prices = el('div', 'prices');
  if (dish.priceIntern != null) prices.append(el('div', 'price-intern', priceText(dish.priceIntern)));
  if (dish.priceExtern != null) prices.append(el('div', 'price-extern', `extern ${priceText(dish.priceExtern)}`));
  head.append(prices);
  body.append(head);
  if (dish.description) body.append(el('p', 'card-desc', dish.description));
  body.append(chips(dish)); // mindestens Nährwerte oder „Nährwerte unbekannt“
  card.append(body);
  return card;
}

function renderStack() {
  const rest = remaining();
  const total = state.dishes.length;
  els.progress.textContent = `${total - rest.length + 1} / ${total}`;
  els.undo.disabled = decidedKeys().length === 0;

  // Vorhandene Karten wiederverwenden (kein Neuladen der Bilder, kein Flackern): die bisher zweite Karte
  // rückt mit einer kurzen Animation nach vorne. Rausfliegende Karten bleiben bis zum Ende ihrer Animation.
  const existing = new Map([...els.stack.querySelectorAll('.card:not(.flying)')].map((c) => [c.dataset.key, c]));
  const top = rest.slice(0, VISIBLE_CARDS);
  top.forEach((dish, i) => {
    let card = existing.get(dish.key);
    existing.delete(dish.key);
    const isNew = !card;
    if (isNew) card = buildCard(dish);
    const wasBehind = !isNew && !card.classList.contains('top');
    card.classList.remove('top', 'behind-1', 'behind-2');
    if (i === 0) {
      card.classList.add('top');
      card.removeAttribute('aria-hidden');
      if (wasBehind) card.classList.add('animate'); // weich von hinten nach vorne
      if (!card.dataset.drag) {
        card.dataset.drag = '1';
        attachDrag(card, dish);
      }
    } else {
      card.classList.add(`behind-${i}`);
      card.setAttribute('aria-hidden', 'true');
      card.style.transform = '';
      setStamps(card, 0);
    }
    if (isNew) els.stack.prepend(card); // neue Karten kommen hinten in den Stapel (Stapelreihenfolge regelt z-index)
  });
  for (const c of existing.values()) c.remove(); // z. B. nach Undo nicht mehr unter den obersten drei
}

function topCard() {
  return els.stack.querySelector('.card.top:not(.flying)');
}

function setStamps(card, dx) {
  const o = Math.min(Math.abs(dx) / SWIPE_THRESHOLD, 1);
  card.querySelector('.stamp.like').style.opacity = dx > 0 || (state.fat && dx < 0) ? o : 0; // Fettsack: auch links ein Like
  card.querySelector('.stamp.nope').style.opacity = dx < 0 && !state.fat ? o : 0;
}

function flyOut(card, dish, verdict, dy = 0) {
  // Flugrichtung folgt der Geste, auch im Fettsack-Modus: sonst springt die nach links gezogene Karte nach rechts.
  const dir = verdict === 'like' ? 1 : -1;
  if (state.fat) {
    if (verdict !== 'like') fatToast(FAT_NOPE[Math.floor(Math.random() * FAT_NOPE.length)]);
    verdict = 'like'; // Ablehnen gibt es nicht
  }
  card.classList.add('flying', 'fly');
  card.classList.remove('top', 'dragging', 'animate');
  card.style.pointerEvents = 'none';
  setStamps(card, dir * SWIPE_THRESHOLD);
  // Reflow, damit die Transition sicher greift
  void card.offsetWidth;
  card.style.transform = `translate(${dir * 150}vw, ${dy}px) rotate(${dir * 30}deg)`;
  card.style.opacity = '0.6';
  // Nur das Ende der eigenen Flug-Bewegung zählt: transitionend steigt aus Kindelementen auf (z. B. das
  // Einblenden des Textes einer eben nachgerückten Karte) und würde die Karte sonst mitten im Flug entfernen.
  let timer = 0;
  const done = (e) => {
    if (e && (e.target !== card || e.propertyName !== 'transform')) return;
    clearTimeout(timer);
    card.removeEventListener('transitionend', done);
    card.remove();
  };
  card.addEventListener('transitionend', done);
  timer = setTimeout(done, 500);
  decide(dish, verdict);
}

function decide(dish, verdict) {
  state.decisions[dish.key] = verdict;
  saveDecisions();
  statVote(dish, verdict);
  if (remaining().length === 0) {
    setTimeout(() => {
      if (remaining().length === 0) render();
    }, 300);
    els.progress.textContent = `${state.dishes.length} / ${state.dishes.length}`;
    for (const c of [...els.stack.querySelectorAll('.card:not(.flying)')]) c.remove();
  } else {
    renderStack();
  }
}

function swipeButton(verdict) {
  if (state.view !== 'swipe') return;
  const card = topCard();
  if (!card) return;
  const dish = state.dishes.find((d) => d.key === card.dataset.key);
  if (dish) flyOut(card, dish, verdict);
}

function undo() {
  const keys = decidedKeys();
  if (!keys.length) return;
  if (!state.fat) statRetract(state.date, keys[keys.length - 1]);
  delete state.decisions[keys[keys.length - 1]];
  saveDecisions();
  render();
  // Zurückgeholte Karte kurz "einfliegen" lassen
  const card = topCard();
  if (card) {
    card.animate(
      [{ transform: 'translateY(-30px) scale(1.04)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'ease-out' }
    );
  }
}

// ---------- Drag / Swipe ----------
function attachDrag(card, dish) {
  let startX = 0, startY = 0, dx = 0, dy = 0, dragging = false, pointerId = null;
  let samples = []; // [{t, x}]
  let tapImg = null;
  let tapText = false;
  let tapAction = null; // wird beim Tipp gesetzt und im click-Ereignis ausgeführt

  card.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (card.classList.contains('flying')) return;
    tapAction = null;
    dragging = true;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = dy = 0;
    samples = [{ t: e.timeStamp, x: e.clientX }];
    tapText = e.target instanceof Element && !e.target.closest('.card-img');
    tapImg = e.target instanceof Element ? e.target.closest('.card-img')?.querySelector('img') ?? null : null;
    card.setPointerCapture(e.pointerId);
    card.classList.remove('animate');
    card.classList.add('dragging');
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId || card.classList.contains('flying')) return;
    dx = e.clientX - startX;
    dy = (e.clientY - startY) * 0.3;
    samples.push({ t: e.timeStamp, x: e.clientX });
    while (samples.length > 2 && e.timeStamp - samples[0].t > 150) samples.shift();
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.06}deg)`;
    setStamps(card, dx);
  });

  const end = (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    card.classList.remove('dragging');
    if (card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
    // Hat ein Knopf (z. B. ✗ mit dem zweiten Finger) die Karte schon weggeschickt, nichts mehr entscheiden
    if (card.classList.contains('flying')) return;

    // Geschwindigkeit der Bewegung in den letzten ~100 ms vor der letzten Bewegung.
    // Wer vor dem Loslassen still hält (> 80 ms), wischt nicht schnell.
    let v = 0;
    const last = samples[samples.length - 1];
    if (last && e.timeStamp - last.t <= 80) {
      const first = samples.find((s) => last.t - s.t <= 100) || samples[0];
      if (last.t > first.t) v = (last.x - first.x) / (last.t - first.t);
    }

    const fast = Math.abs(v) > VELOCITY_THRESHOLD && Math.abs(dx) > 20 && Math.sign(v) === Math.sign(dx);
    if (e.type !== 'pointercancel' && (Math.abs(dx) > SWIPE_THRESHOLD || fast)) {
      flyOut(card, dish, dx > 0 ? 'like' : 'dislike', dy);
    } else {
      card.classList.add('animate');
      card.style.transform = '';
      setStamps(card, 0);
      // Tipp (kaum Bewegung) auf das Bild: groß anzeigen
      // Tipp: die Aktion erst beim „click“ ausführen. Auf dem Handy trifft der Klick nach dem Loslassen
      // die Stelle, an der das Overlay schon liegt, und würde es sofort wieder schließen.
      if (e.type === 'pointerup' && Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        if (tapImg) tapAction = () => openLightbox(tapImg);
        else if (tapText) tapAction = () => openDetail(dish);
        // Kommt kein click (abgebrochener Tipp), darf die Aktion nicht auf einen späteren fremden click warten
        setTimeout(() => { tapAction = null; }, 400);
      }
    }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
  card.addEventListener('click', () => {
    const act = tapAction;
    tapAction = null;
    act?.();
  });
}

// ---------- Vorschläge aus der Umgebung ----------
function nearbySection() {
  const sec = el('section', 'nearby');
  sec.append(el('h3', 'nearby-title', 'Stattdessen in der Nähe'));
  const items = el('div', 'nearby-list');
  const link = (cls, eintrag) => {
    const a = el('a', cls);
    a.href = nearbyUrl(eintrag, state.location);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  for (const n of nearbyFor(state.location)) {
    // Auf- und zuklappbar: <details> funktioniert per Touch, Maus und Tastatur ohne eigenen Code.
    const box = el('details', 'nearby-item');
    const head = el('summary', 'nearby-main');
    head.append(el('span', 'nearby-icon', n.icon));
    const txt = el('span', 'nearby-text');
    txt.append(el('span', 'nearby-name', n.name), el('span', 'nearby-art muted', n.art));
    head.append(txt, el('span', 'nearby-go', '▾'));
    box.append(head);
    const body = el('div', 'nearby-body');
    for (const l of n.lokale || []) {
      const row = el('a', 'nearby-lokal');
      row.href = lokalUrl(l, state.location);
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
      row.append(el('strong', null, `${l.name} ↗`));
      if (l.hinweis) row.append(el('span', 'muted', l.hinweis));
      row.setAttribute('aria-label', `${l.name}${l.hinweis ? ', ' + l.hinweis : ''}, in Google Maps öffnen`);
      body.append(row);
    }
    if (!n.lokale?.length) {
      const a = el('a', 'nearby-map', 'In der Karte suchen ↗');
      a.href = nearbyUrl(n, state.location);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      body.append(a);
    }
    box.append(body);
    items.append(box);
  }
  sec.append(items);
  return sec;
}

// ---------- Übersicht ----------
function renderSummary() {
  const list = els.summaryList;
  list.textContent = '';
  const liked = state.dishes.filter((d) => state.decisions[d.key] === 'like');
  const total = state.dishes.length;
  $('view-summary').classList.toggle('is-empty', liked.length === 0);

  if (liked.length === 0) {
    const box = el('div', 'summary-empty');
    box.append(el('div', 'message-icon', '🤷'));
    const msg = el('div');
    msg.append(el('p', null, 'Heute nichts dabei.'), el('p', 'muted', 'Vielleicht morgen?'));
    box.append(msg);
    list.append(box);
    list.append(nearbySection());
  } else {
    // Gruppen nach Kantine (Kantine, Pavillon, Bistro), innerhalb der Gruppe aufsteigend nach kcal.
    const groups = state.menu.restaurants
      .map((r) => ({ r, dishes: liked.filter((d) => d.restaurantId === r.id).sort(byKcal) }))
      .filter((g) => g.dishes.length)
      .sort((a, b) => restRank(a.r.id) - restRank(b.r.id));
    for (const { r, dishes } of groups) {
      const group = el('section', 'group');
      const head = el('h3', 'group-head');
      head.append(el('span', null, r.name));
      const cnt = el('span', 'group-count', String(dishes.length));
      cnt.setAttribute('aria-label', `${dishes.length} Gerichte`);
      head.append(cnt);
      group.append(head);
      const items = el('div', 'group-items');
      group.append(items);

      for (const d of dishes) {
        const row = el('div', 'fav');
        const thumb = el('div', 'fav-thumb');
        imageInto(thumb, d.image, '', true);
        // Wie auf der Karte: Bild antippen zeigt es groß, Text antippen die Details
        tappable(thumb, d.image ? `Bild von ${d.name} groß anzeigen` : `${d.name}: Details anzeigen`, () => {
          const img = thumb.querySelector('img'); // fehlt, wenn das Bild nicht lädt (dann Platzhalter)
          if (img) { img.alt = d.name; openLightbox(img); } else openDetail(d);
        });
        row.append(thumb);
        const main = el('div', 'fav-main');
        tappable(main, `${d.name}: Details anzeigen`, () => openDetail(d));
        main.append(el('div', 'fav-name', d.name));
        const meta = el('div', 'fav-meta');
        if (d.priceIntern != null) meta.append(el('span', 'fav-price', priceText(d.priceIntern)));
        for (const c of chips(d).children) meta.append(c.cloneNode(true));
        main.append(meta);
        row.append(main);
        const rm = el('button', 'fav-remove', '✕');
        rm.hidden = state.fat; // Fettsack gibt nichts mehr her
        rm.type = 'button';
        rm.title = 'Aus Favoriten entfernen';
        rm.setAttribute('aria-label', `${d.name} aus Favoriten entfernen`);
        rm.addEventListener('click', () => {
          state.decisions[d.key] = 'dislike';
          saveDecisions();
          statVote(d, 'dislike');
          renderSummary();
        });
        row.append(rm);
        items.append(row);
      }
      list.append(group);
    }
  }
  if (state.fat) {
    els.summaryCount.textContent = `${liked.length} von ${total} Kalorienbomben geliked. Du konntest ja nicht anders.`;
    return;
  }
  const what = state.filter.length === 1 ? CATEGORY_DATIVE[state.filter[0]] : 'Gerichten';
  const adj = DIETS[state.diet].adj;
  els.summaryCount.textContent = `${liked.length} von ${total} ${adj ? adj + ' ' : ''}${what} geliked`;
}

// Menü unter den Knopf setzen; im Querformat passt es sonst nicht unter den Knopf, dann nach oben schieben und scrollen lassen
function placeMenu(menu, btn) {
  const r = btn.getBoundingClientRect();
  const w = menu.offsetWidth;
  menu.style.left = `${Math.round(Math.max(8, Math.min(r.left, innerWidth - w - 8)))}px`;
  const top = Math.round(r.bottom + 6);
  menu.style.top = `${top}px`;
  const h = menu.offsetHeight;
  if (top + h > innerHeight - 8) menu.style.top = `${Math.max(8, innerHeight - 8 - h)}px`;
}

// ---------- Ernährungs-Menü ----------
const dietMenu = $('diet-menu');
function setDiet(key) {
  closeDietMenu();
  if (key === state.diet) return;
  state.diet = key;
  try {
    if (key === 'alles') localStorage.removeItem(DIET_KEY);
    else localStorage.setItem(DIET_KEY, key);
  } catch {
    /* ohne Speicher gilt die Wahl bis zum Neuladen */
  }
  applyFilter();
  if (state.menu) render();
  $('diet-btn')?.focus();
}
function openDietMenu(btn) {
  closeLocMenu();
  closePaletteMenu();
  closeCatMenu();
  dietMenu.textContent = '';
  // Anzahl in den aktiven Kategorien, also genau so viele Karten, wie man dann im Stapel hätte
  const inCats = state.allDishes.filter((x) => state.filter.includes(categoryOf(x)));
  for (const [key, d] of Object.entries(DIETS)) {
    const item = el('button', 'diet-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(key === state.diet));
    const n = d.allow ? inCats.filter((x) => d.allow.includes(x.diet)).length : inCats.length;
    item.append(el('span', 'diet-item-icon', d.icon));
    const txt = el('span', 'diet-item-text');
    txt.append(el('span', 'diet-item-label', d.label), el('span', 'diet-item-hint', d.hint));
    item.append(txt);
    if (state.allDishes.length) item.append(el('span', 'cat-count', String(n)));
    item.append(el('span', 'diet-check', key === state.diet ? '✓' : ''));
    item.addEventListener('click', () => setDiet(key));
    dietMenu.append(item);
  }
  dietMenu.append(el('p', 'diet-note', 'Kantinen-Labels sind lückenhaft. Fleisch und Fisch werden am Namen erkannt, ohne Gewähr.'));
  dietMenu.hidden = false;
  placeMenu(dietMenu, btn);
  btn.setAttribute('aria-expanded', 'true');
  (dietMenu.querySelector('[aria-checked="true"]') || dietMenu.querySelector('.diet-item')).focus();
}
function closeDietMenu() {
  if (dietMenu.hidden) return;
  dietMenu.hidden = true;
  $('diet-btn')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('pointerdown', (e) => {
  if (!dietMenu.hidden && !dietMenu.contains(e.target) && !e.target.closest('#diet-btn')) closeDietMenu();
});
window.addEventListener('resize', closeDietMenu);
document.addEventListener(
  'keydown',
  (e) => {
    if (dietMenu.hidden) return;
    const items = [...dietMenu.querySelectorAll('.diet-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      closeDietMenu();
      $('diet-btn')?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
    // solange das Menü offen ist, nicht im Hintergrund swipen/rückgängig machen
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
  },
  true
);

// ---------- Kategorie-Menü (Mehrfachauswahl, bleibt beim Antippen offen) ----------
const catMenu = $('cat-menu');
function fillCatMenu() {
  const focused = catMenu.querySelectorAll('.diet-item');
  const idx = [...focused].indexOf(document.activeElement);
  catMenu.textContent = '';
  for (const c of CATEGORIES) {
    const active = state.filter.includes(c);
    const n = catCounts[c] || 0;
    if (!n && !active) continue; // Kategorien ohne Gerichte an diesem Tag ausblenden
    const item = el('button', 'diet-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitemcheckbox');
    item.setAttribute('aria-checked', String(active));
    const txt = el('span', 'diet-item-text');
    txt.append(el('span', 'diet-item-label', CATEGORY_PLURAL[c]));
    item.append(txt, el('span', 'cat-count', String(n)), el('span', 'diet-check', active ? '✓' : ''));
    item.addEventListener('click', () => toggleCategory(c));
    catMenu.append(item);
  }
  catMenu.append(el('p', 'diet-note', 'Mehrfachauswahl möglich, mindestens eine Kategorie bleibt aktiv.'));
  if (idx >= 0) catMenu.querySelectorAll('.diet-item')[idx]?.focus();
}
function positionCatMenu() {
  const btn = $('cat-btn');
  if (!btn || catMenu.hidden) return;
  placeMenu(catMenu, btn);
}
function openCatMenu(btn) {
  closeDietMenu();
  closeLocMenu();
  closePaletteMenu();
  stripRebuilding = true; // scrollIntoView darf das Menü nicht gleich wieder schließen
  btn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  setTimeout(() => { stripRebuilding = false; }, 100);
  catMenu.hidden = false;
  fillCatMenu();
  positionCatMenu();
  btn.setAttribute('aria-expanded', 'true');
  (catMenu.querySelector('[aria-checked="true"]') || catMenu.querySelector('.diet-item')).focus();
}
function closeCatMenu() {
  if (catMenu.hidden) return;
  catMenu.hidden = true;
  $('cat-btn')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('pointerdown', (e) => {
  if (!catMenu.hidden && !catMenu.contains(e.target) && !e.target.closest('#cat-btn')) closeCatMenu();
});
window.addEventListener('resize', closeCatMenu);
document.addEventListener(
  'keydown',
  (e) => {
    if (catMenu.hidden) return;
    const items = [...catMenu.querySelectorAll('.diet-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      closeCatMenu();
      $('cat-btn')?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
  },
  true
);

// ---------- Standort-Menü ----------
const locMenu = $('loc-menu');
const locBtn = $('loc-btn');
// Knopf links neben den Tagen: Kürzel (FFM/DUS/HAN) statt voller Name, damit er so schmal wie eine Tages-Kachel bleibt
function renderLocBtn() {
  const l = locationOf(state.location);
  $('loc-name').textContent = l.short;
  locBtn.setAttribute('aria-label', `Standort: ${l.name}. Ändern`);
  locBtn.title = l.name;
}
renderLocBtn();
locBtn.addEventListener('click', () => (locMenu.hidden ? openLocMenu(locBtn) : closeLocMenu()));
function setLocation(id) {
  closeLocMenu();
  if (id === state.location) return locBtn.focus();
  state.location = id;
  renderLocBtn();
  try {
    localStorage.setItem(LOCATION_KEY, id);
  } catch {
    /* ohne Speicher gilt die Wahl bis zum Neuladen */
  }
  load().then(() => locBtn.focus());
}
function openLocMenu(btn) {
  closeDietMenu();
  closeCatMenu();
  closePaletteMenu();
  locMenu.textContent = '';
  for (const l of LOCATIONS) {
    const item = el('button', 'diet-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(l.id === state.location));
    item.append(el('span', 'diet-item-icon', '📍'));
    const txt = el('span', 'diet-item-text');
    txt.append(el('span', 'diet-item-label', l.name));
    item.append(txt, el('span', 'diet-check', l.id === state.location ? '✓' : ''));
    item.addEventListener('click', () => setLocation(l.id));
    locMenu.append(item);
  }
  locMenu.append(el('p', 'diet-note', 'Die Wahl wird auf diesem Gerät gespeichert. Bewertungen bleiben pro Gericht erhalten.'));
  locMenu.hidden = false;
  placeMenu(locMenu, btn);
  btn.setAttribute('aria-expanded', 'true');
  (locMenu.querySelector('[aria-checked="true"]') || locMenu.querySelector('.diet-item')).focus();
}
function closeLocMenu() {
  if (locMenu.hidden) return;
  locMenu.hidden = true;
  locBtn.setAttribute('aria-expanded', 'false');
}
document.addEventListener('pointerdown', (e) => {
  if (!locMenu.hidden && !locMenu.contains(e.target) && !e.target.closest('#loc-btn')) closeLocMenu();
});
window.addEventListener('resize', closeLocMenu);
document.addEventListener(
  'keydown',
  (e) => {
    if (locMenu.hidden) return;
    const items = [...locMenu.querySelectorAll('.diet-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      closeLocMenu();
      locBtn.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
  },
  true
);

// ---------- Tagesübersicht: alle Gerichte ungefiltert als Kacheln ----------
const sheet = {
  root: $('all-sheet'),
  body: $('all-body'),
  sub: $('all-sub'),
  close: $('all-close'),
  prevFocus: null,
};

// Element per Tippen, Klick, Enter oder Leertaste bedienbar machen
function tappable(node, label, action) {
  node.classList.add('tappable');
  node.tabIndex = 0;
  node.setAttribute('role', 'button');
  node.setAttribute('aria-label', label);
  node.addEventListener('click', action);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  });
}
function buildTile(d) {
  const decision = state.decisions[d.key];
  const tile = el('article', 'tile' + (decision === 'dislike' ? ' is-nope' : decision === 'like' ? ' is-like' : ''));
  const img = el('div', 'tile-img');
  imageInto(img, d.image, d.name, true);
  img.append(el('span', 'tile-badge', shortName(d.restaurantName)));
  if (decision) {
    const mark = el('span', 'tile-mark', decision === 'like' ? '♥' : '✕');
    mark.setAttribute('aria-label', decision === 'like' ? 'geliked' : 'abgelehnt');
    img.append(mark);
  }
  tile.append(img);
  const body = el('div', 'tile-body');
  body.classList.add('tappable');
  body.tabIndex = 0;
  body.setAttribute('role', 'button');
  body.setAttribute('aria-label', `${d.name}: Details anzeigen`);
  body.addEventListener('click', () => openDetail(d));
  body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openDetail(d);
    }
  });
  const name = el('h4', 'tile-name', d.name);
  name.title = d.description ? `${d.name} – ${d.description}` : d.name;
  body.append(name);
  const meta = el('div', 'tile-meta');
  if (d.priceIntern != null) meta.append(el('span', 'tile-price', priceText(d.priceIntern)));
  for (const c of chips(d).children) if (!c.classList.contains('allergen')) meta.append(c.cloneNode(true));
  body.append(meta);
  tile.append(body);
  return tile;
}

function renderAllSheet() {
  const list = sheet.body;
  list.textContent = '';
  const n = state.allDishes.length;
  const liked = state.allDishes.filter((d) => state.decisions[d.key] === 'like').length;
  sheet.sub.textContent = `${longDate.format(parseISO(state.date))} · ${n} ${n === 1 ? 'Gericht' : 'Gerichte'}${liked ? ` · ${liked} ♥` : ''}`;
  for (const c of CATEGORIES) {
    const dishes = state.allDishes.filter((d) => categoryOf(d) === c); // bereits nach Kantine, dann kcal sortiert
    if (!dishes.length) continue;
    const sec = el('section', 'tile-group');
    const head = el('h3', 'group-head');
    head.append(el('span', null, CATEGORY_PLURAL[c]), el('span', 'tile-group-count', String(dishes.length)));
    sec.append(head);
    const grid = el('div', 'tiles');
    for (const d of dishes) grid.append(buildTile(d));
    sec.append(grid);
    list.append(sec);
  }
}

function openAllSheet() {
  if (!state.allDishes.length) return;
  renderAllSheet();
  sheet.prevFocus = document.activeElement;
  sheet.root.hidden = false;
  sheet.body.scrollTop = 0;
  document.body.classList.add('sheet-open');
  sheet.close.focus();
}
function closeAllSheet() {
  if (sheet.root.hidden) return;
  sheet.root.hidden = true;
  document.body.classList.remove('sheet-open');
  if (sheet.prevFocus && sheet.prevFocus.focus) sheet.prevFocus.focus();
}
sheet.close.addEventListener('click', closeAllSheet);
document.addEventListener(
  'keydown',
  (e) => {
    if (sheet.root.hidden) return;
    if (!lightbox.hidden || !detail.hidden) return; // zuerst Bild oder Detail schließen, deren Handler folgt
    if (e.key === 'Escape') closeAllSheet();
    // solange die Übersicht offen ist, nicht im Hintergrund swipen/rückgängig machen
    if (['ArrowLeft', 'ArrowRight', 'Escape', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
  },
  true
);

// ---------- Reset ----------
// Eigener Dialog statt confirm(): confirm() ist in eingebetteten/sandboxed Seiten gesperrt.
function askConfirm(text) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    els.confirmText.textContent = text;
    els.confirm.hidden = false;
    els.confirmNo.focus();
    const close = (result) => {
      els.confirm.hidden = true;
      els.confirmYes.removeEventListener('click', yes);
      els.confirmNo.removeEventListener('click', no);
      els.confirm.removeEventListener('click', backdrop);
      document.removeEventListener('keydown', esc, true);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(result);
    };
    const yes = () => close(true);
    const no = () => close(false);
    const backdrop = (e) => { if (e.target === els.confirm) close(false); };
    const esc = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(false); }
      // nicht swipen oder rückgängig machen, solange der Dialog offen ist
      else if (['ArrowLeft', 'ArrowRight', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
    };
    els.confirmYes.addEventListener('click', yes);
    els.confirmNo.addEventListener('click', no);
    els.confirm.addEventListener('click', backdrop);
    document.addEventListener('keydown', esc, true);
  });
}

async function reset() {
  if (!state.date) return;
  if (!(await askConfirm(`Alle Bewertungen für ${longDate.format(parseISO(state.date))} zurücksetzen?`))) return;
  if (!state.fat) for (const key of Object.keys(state.decisions)) statRetract(state.date, key);
  state.decisions = {};
  saveDecisions();
  if (state.menu) render();
}

// ---------- Events ----------
els.like.addEventListener('click', () => swipeButton('like'));
els.nope.addEventListener('click', () => swipeButton('dislike'));
els.undo.addEventListener('click', undo);
els.reset.addEventListener('click', reset);
els.again.addEventListener('click', reset);
els.retry.addEventListener('click', load);

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (!lightbox.hidden || !detail.hidden) return; // Bild oder Detailansicht liegt darüber: nicht im Hintergrund swipen
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    swipeButton('like');
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    swipeButton('dislike');
  } else if ((e.key === 'z' || e.key === 'Backspace') && state.view === 'swipe') {
    undo();
  }
});

window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (isValidISO(h) && h !== state.date) selectDate(h);
});

// ---------- Design: System / Hell / Dunkel (Standard: System, folgt dem Gerät) ----------
const THEME_KEY = 'swipe-theme';
// Umgeschaltet wird im Design-Menü (🎨) zusammen mit dem Farbthema.
const THEME_UI = {
  system: { icon: '🖥️', label: 'System' },
  light: { icon: '☀️', label: 'Hell' },
  dark: { icon: '🌙', label: 'Dunkel' },
};
const darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function loadTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'system'; // nichts gespeichert (auch altes "system"): System
  } catch {
    return 'system';
  }
}
let themeMode = loadTheme();
function currentTheme() {
  return themeMode === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : themeMode;
}
function applyTheme() {
  document.documentElement.dataset.theme = currentTheme();
  syncThemeColor();
}
// Browserleiste in der Farbe der Kopfzeile
function syncThemeColor() {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  if (c) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
}
function setThemeMode(mode) {
  themeMode = mode;
  try {
    if (themeMode === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, themeMode);
  } catch {
    /* ohne Speicher gilt die Wahl nur bis zum Neuladen */
  }
  applyTheme();
}
darkQuery?.addEventListener?.('change', () => themeMode === 'system' && applyTheme());
applyTheme();

// ---------- Farbthema (unabhängig von Hell/Dunkel), im selben Menü wie Hell/Dunkel/System ----------
const PALETTE_KEY = 'swipe-palette';
const PALETTES = [
  { id: 'classic', label: 'Klassisch', hint: 'Blau und Weiß' },
  { id: 'nordic', label: 'Nordic Earth & Sage', hint: 'Waldgrün und Sand' },
  { id: 'editorial', label: 'Warm Editorial', hint: 'Terrakotta und Creme' },
];
const paletteMenu = $('palette-menu');
const paletteBtn = $('palette-btn');
function loadPalette() {
  try {
    const p = localStorage.getItem(PALETTE_KEY);
    return PALETTES.some((x) => x.id === p) ? p : 'classic';
  } catch {
    return 'classic';
  }
}
let paletteId = loadPalette();
function applyPalette() {
  if (paletteId === 'classic') delete document.documentElement.dataset.palette;
  else document.documentElement.dataset.palette = paletteId;
  const p = PALETTES.find((x) => x.id === paletteId);
  paletteBtn.setAttribute('aria-label', `Design: ${THEME_UI[themeMode].label}, ${p.label}. Ändern`);
  paletteBtn.title = `Design: ${THEME_UI[themeMode].label} · ${p.label}`;
  syncThemeColor();
}
function setPalette(id) {
  closePaletteMenu();
  paletteId = id;
  try {
    if (id === 'classic') localStorage.removeItem(PALETTE_KEY);
    else localStorage.setItem(PALETTE_KEY, id);
  } catch {
    /* ohne Speicher gilt die Wahl nur bis zum Neuladen */
  }
  applyPalette();
  paletteBtn.focus();
}
paletteBtn.addEventListener('click', () => (paletteMenu.hidden ? openPaletteMenu(paletteBtn) : closePaletteMenu()));
function openPaletteMenu(btn) {
  closeDietMenu();
  closeCatMenu();
  closeLocMenu();
  fillPaletteMenu();
  paletteMenu.hidden = false;
  placeMenu(paletteMenu, btn);
  btn.setAttribute('aria-expanded', 'true');
  (paletteMenu.querySelector('.diet-item[aria-checked="true"]') || paletteMenu.querySelector('.diet-item')).focus();
}
function fillPaletteMenu() {
  paletteMenu.textContent = '';
  // Hell / Dunkel / System als Umschalter oben; das Menü bleibt dabei offen
  paletteMenu.append(el('p', 'menu-head', 'Darstellung'));
  const modes = el('div', 'mode-row');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Hell oder Dunkel');
  for (const m of ['system', 'light', 'dark']) {
    const b = el('button', 'mode-btn');
    b.type = 'button';
    b.dataset.mode = m;
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(m === themeMode));
    b.append(el('span', 'mode-icon', THEME_UI[m].icon), el('span', null, THEME_UI[m].label));
    b.addEventListener('click', () => {
      setThemeMode(m);
      applyPalette();
      fillPaletteMenu(); // Häkchen und Vorschaupunkte in neuem Hell/Dunkel
      paletteMenu.querySelector(`[data-mode="${m}"]`).focus();
    });
    modes.append(b);
  }
  paletteMenu.append(modes, el('p', 'menu-head', 'Farbthema'));
  for (const p of PALETTES) {
    const item = el('button', 'diet-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(p.id === paletteId));
    const sw = el('span', 'palette-swatch');
    sw.setAttribute('aria-hidden', 'true');
    // Farben kommen aus styles.css: Palette und Hell/Dunkel des Swatches folgen der Seite
    sw.dataset.palette = p.id;
    sw.dataset.theme = document.documentElement.dataset.theme || 'light';
    for (let k = 0; k < 3; k++) sw.append(document.createElement('i'));
    const txt = el('span', 'diet-item-text');
    txt.append(el('span', 'diet-item-label', p.label), el('span', 'diet-item-hint', p.hint));
    item.append(sw, txt, el('span', 'diet-check', p.id === paletteId ? '✓' : ''));
    item.addEventListener('click', () => setPalette(p.id));
    paletteMenu.append(item);
  }
  paletteMenu.append(el('p', 'diet-note', 'Wird auf diesem Gerät gespeichert. „System“ folgt der Einstellung des Geräts.'));
}
function closePaletteMenu() {
  if (paletteMenu.hidden) return;
  paletteMenu.hidden = true;
  paletteBtn.setAttribute('aria-expanded', 'false');
}
document.addEventListener('pointerdown', (e) => {
  if (!paletteMenu.hidden && !paletteMenu.contains(e.target) && !e.target.closest('#palette-btn')) closePaletteMenu();
});
window.addEventListener('resize', closePaletteMenu);
document.addEventListener(
  'keydown',
  (e) => {
    if (paletteMenu.hidden) return;
    const items = [...paletteMenu.querySelectorAll('.mode-btn, .diet-item')];
    const i = items.indexOf(document.activeElement);
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && document.activeElement?.classList.contains('mode-btn')) {
      e.preventDefault();
      items[Math.min(2, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)))]?.focus();
    } else if (e.key === 'Escape') {
      closePaletteMenu();
      paletteBtn.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'z', 'Backspace'].includes(e.key)) e.stopPropagation();
  },
  true
);
applyPalette();

// ---------- Bild groß ----------
const lightbox = el('div', 'lightbox');
lightbox.hidden = true;
lightbox.setAttribute('role', 'dialog');
lightbox.setAttribute('aria-modal', 'true');
lightbox.setAttribute('aria-label', 'Bild vergrößert');
const lightboxImg = document.createElement('img');
lightbox.append(lightboxImg);
document.body.append(lightbox);
function openLightbox(src) {
  lightboxImg.src = src.currentSrc || src.src;
  lightboxImg.alt = src.alt;
  lightbox.hidden = false;
}
function closeLightbox() {
  lightbox.hidden = true;
  lightboxImg.removeAttribute('src');
}
lightbox.addEventListener('click', closeLightbox);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !lightbox.hidden) { e.stopImmediatePropagation(); closeLightbox(); }
}, true);
document.addEventListener('click', (e) => {
  const img = e.target instanceof Element && e.target.closest('.tile-img')?.querySelector('img');
  if (img) openLightbox(img);
});

// ---------- Beschreibung groß ----------
const detail = el('div', 'lightbox detail');
detail.hidden = true;
detail.setAttribute('role', 'dialog');
detail.setAttribute('aria-modal', 'true');
const detailBox = el('div', 'detail-box');
detailBox.tabIndex = -1;
detail.append(detailBox);
document.body.append(detail);
let detailPrevFocus = null;
function openDetail(dish) {
  detailPrevFocus = document.activeElement;
  detailBox.textContent = '';
  const head = el('div', 'card-head');
  head.append(el('h2', 'card-name', dish.name));
  const prices = el('div', 'prices');
  if (dish.priceIntern != null) prices.append(el('div', 'price-intern', priceText(dish.priceIntern)));
  if (dish.priceExtern != null) prices.append(el('div', 'price-extern', `extern ${priceText(dish.priceExtern)}`));
  head.append(prices);
  detailBox.append(head);
  detailBox.append(el('p', 'detail-rest muted', shortName(dish.restaurantName)));
  if (dish.description) detailBox.append(el('p', 'detail-desc', dish.description));
  detailBox.append(chips(dish));
  if (dish.nutritionSource === 'ki') {
    // Wie bei den Allergenen: Kürzel und Erklärung, damit klar ist, woher die Zahlen kommen
    detailBox.append(el('h3', 'detail-allergens-title', 'Nährwerte'));
    const dl = el('dl', 'detail-ki');
    dl.append(
      el('dt', 'chip ki', 'KI'),
      el('dd', '', 'KI-generierte Schätzung, keine Angabe der Kantine. Kann deutlich abweichen.')
    );
    detailBox.append(dl);
  }
  if (dish.allergens.length) {
    // Kürzel ausgeschrieben, damit man weiß, was was ist
    detailBox.append(el('h3', 'detail-allergens-title', 'Allergene & Zusatzstoffe'));
    const dl = el('dl', 'detail-allergens');
    for (const a of dish.allergens) {
      dl.append(el('dt', 'chip allergen', a.code), el('dd', '', a.name));
    }
    detailBox.append(dl);
  }
  detail.setAttribute('aria-label', dish.name);
  detail.hidden = false;
  detailBox.focus({ preventScroll: true });
}
function closeDetail() {
  detail.hidden = true;
  if (detailPrevFocus?.isConnected) detailPrevFocus.focus({ preventScroll: true });
  detailPrevFocus = null;
}
detail.addEventListener('click', closeDetail);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !detail.hidden) { e.stopImmediatePropagation(); closeDetail(); }
}, true);

// ---------- Easter Egg: Fettsack-Modus ----------
// Aktivieren/beenden: „fettsack“ tippen (Tastatur), 5× schnell auf das Datum tippen (Handy) oder auf den Banner tippen (beenden).
// Zeigt nur die kalorienreichsten Gerichte, jedes Nope zählt als Like. Bewertungen bleiben im Speicher (kein localStorage).
const FAT_NOPE = [
  'Ablehnen? Nicht mit dir. 🐷',
  'Nope gibt es nicht. Nur Nachschlag.',
  'Dein Daumen wollte eigentlich ♥.',
  'Diät ist morgen. Wirklich.',
  'Das war ein Like. Der Kühlschrank hat entschieden.',
];
const fatBanner = $('fat-banner');
const fatToastEl = el('div', 'fat-toast');
fatToastEl.setAttribute('role', 'status');
fatToastEl.hidden = true;
document.body.append(fatToastEl);
let fatToastTimer = 0;
function fatToast(text) {
  fatToastEl.textContent = text;
  fatToastEl.hidden = false;
  clearTimeout(fatToastTimer);
  fatToastTimer = setTimeout(() => { fatToastEl.hidden = true; }, 2200);
}
// Regen aus Fast Food beim Aktivieren. Reine Dekoration: kein Eingriff in Bedienung, bei „weniger Bewegung“ entfällt er.
const FAT_FOOD = ['🌭', '🍔', '🍕', '🍟', '🍩', '🥓', '🍗', '🍰'];
function fatRain() {
  // Bei „Bewegung reduzieren“ (auf iPhones oft aktiv) kein Fallen, sondern kurzes Ein- und Ausblenden an Ort und Stelle.
  const still = !!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const rain = el('div', 'fat-rain' + (still ? ' still' : ''));
  rain.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 44; i++) {
    const f = el('span', 'fat-drop', FAT_FOOD[Math.floor(Math.random() * FAT_FOOD.length)]);
    f.style.left = `${Math.random() * 92}%`;
    if (still) f.style.top = `${10 + Math.random() * 75}%`;
    f.style.fontSize = `${24 + Math.random() * 28}px`;
    f.style.setProperty('--dur', `${1.8 + Math.random() * 1.6}s`);
    f.style.setProperty('--delay', `${Math.random() * 1.4}s`);
    f.style.setProperty('--spin', `${(Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 540)}deg`);
    rain.append(f);
  }
  document.body.append(rain);
  setTimeout(() => rain.remove(), 4800);
}
function setFat(on) {
  if (state.fat === on) return;
  state.fat = on;
  document.body.classList.toggle('fat', on);
  fatBanner.hidden = !on;
  state.decisions = on ? {} : loadDecisions(state.date);
  applyFilter();
  if (state.menu) render();
  fatToast(on ? '🐷 Fettsack-Modus aktiviert' : 'Fettsack-Modus beendet. Salat?');
  if (on) fatRain();
}
fatBanner.addEventListener('click', () => setFat(false));
let fatKeys = '';
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  fatKeys = (fatKeys + e.key.toLowerCase()).slice(-8);
  if (fatKeys === 'fettsack') { fatKeys = ''; setFat(!state.fat); }
});
let fatTaps = 0, fatLastTap = 0;
$('day-title').addEventListener('click', () => {
  const now = Date.now();
  fatTaps = now - fatLastTap < 900 ? fatTaps + 1 : 1;
  fatLastTap = now;
  if (fatTaps >= 5) { fatTaps = 0; setFat(!state.fat); }
});

// ---------- Easter Egg: Tablett-Rush (Minispiel) ----------
// Starten: 🎮-Knopf oben neben dem Farbthema, „mahlzeit“ tippen (Tastatur) oder 5× schnell auf den Fortschrittszähler („3 / 12“), den Titel „Deine Favoriten“
// bzw. das Teller-Symbol der Leer-Ansicht tippen (Handy). Der Code liegt in game.js und wird erst dann geladen.
let gameOpen = false;
async function openGame() {
  if (gameOpen) return;
  gameOpen = true;
  try {
    const { startGame } = await import('./game.js');
    startGame({
      onClose: () => { gameOpen = false; },
      // Runde anonym in die Bestenliste (nur wenn die Statistik eingerichtet und nicht abgeschaltet ist)
      onScore: (s, seconds) => {
        const body = roundPayload(s, seconds, state.location);
        return body ? rpc('submit_round', body) : null;
      },
    });
  } catch { gameOpen = false; }
}
$('game-btn').addEventListener('click', openGame);
let gameKeys = '';
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  gameKeys = (gameKeys + e.key.toLowerCase()).slice(-8);
  if (gameKeys === 'mahlzeit') { gameKeys = ''; openGame(); }
});
let gameTaps = 0, gameLastTap = 0;
for (const target of [$('progress'), $('summary-list')?.previousElementSibling, document.querySelector('#view-empty .message-icon')]) {
  target?.addEventListener('click', () => {
    const now = Date.now();
    gameTaps = now - gameLastTap < 900 ? gameTaps + 1 : 1;
    gameLastTap = now;
    if (gameTaps >= 5) { gameTaps = 0; openGame(); }
  });
}

// ---------- Essens-Explosion beim Start ----------
// Reine Dekoration, aus dem Knopf heraus. Bei „weniger Bewegung“ fliegt nichts, die Emojis blenden nur kurz ein und aus.
const BURST_FOOD = ['🍕', '🍔', '🌭', '🍟', '🌮', '🌯', '🥗', '🍝', '🍜', '🍣', '🍛', '🥙', '🥨', '🥐', '🥪', '🍳', '🥩', '🍗', '🥕', '🍅', '🥦', '🍎', '🍌', '🍓', '🍰', '🍩', '🍪', '🧀', '🍞', '🥟'];
function foodBurst(x, y) {
  const still = !!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const box = el('div', 'burst' + (still ? ' still' : ''));
  box.setAttribute('aria-hidden', 'true');
  const n = 36;
  for (let i = 0; i < n; i++) {
    const f = el('span', 'burst-item', BURST_FOOD[Math.floor(Math.random() * BURST_FOOD.length)]);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 90 + Math.random() * Math.max(140, Math.min(innerWidth, innerHeight) * 0.55);
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    f.style.fontSize = `${22 + Math.random() * 22}px`;
    f.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    f.style.setProperty('--dy', `${Math.sin(ang) * dist + 40}px`); // etwas nach unten gezogen wie von Schwerkraft
    f.style.setProperty('--spin', `${(Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 420)}deg`);
    f.style.setProperty('--dur', `${0.9 + Math.random() * 0.7}s`);
    box.append(f);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 2000);
}

// ---------- Hinweis bei Untätigkeit ----------
// Passiert auf der Swipe-Ansicht ein paar Sekunden lang nichts, zeigt die App, was zu tun ist: zufällig Like oder Nope poppt
// kurz auf (Knopf wippt, Karte rückt ein Stück in die Richtung, Stempel erscheint; höchstens 13 px, die Karte hat 14 px Rand, sonst scrollt die Seite seitlich). Jede Eingabe bricht den Hinweis ab und startet die
// Wartezeit neu. Höchstens HINT_MAX Hinweise pro Pause, nie über Dialogen, Menüs, Spiel oder im Fettsack-Modus.
// Gezählt wird in Sekunden-Ticks statt mit Date (die Tests frieren die Uhr ein). Bei reduzierter Bewegung gibt es nur Stempel und Ring.
const HINT_IDLE_SECS = 7; // bis zum ersten Hinweis
const HINT_GAP_SECS = 5; // zwischen zwei Hinweisen
const HINT_MAX = 3;
const HINT_MS = 1100;
let hintIdle = 0, hintGap = 0, hintCount = 0, hintSide = null, hintTimer = 0;
let hintAnims = [];
function hintBlocked() {
  return document.hidden || state.view !== 'swipe' || state.fat || gameOpen || !topCard() ||
    !!document.querySelector('.modal:not([hidden]), .sheet:not([hidden]), .lightbox:not([hidden]), .diet-menu:not([hidden])');
}
function cancelHint() {
  if (!hintTimer) return;
  clearTimeout(hintTimer);
  hintTimer = 0;
  for (const a of hintAnims) a.cancel();
  hintAnims = [];
  const card = topCard();
  if (card) setStamps(card, 0);
  delete els.views.swipe.dataset.hint;
}
function playHint() {
  const card = topCard();
  if (!card) return;
  hintSide = hintCount === 0 ? (Math.random() < 0.5 ? 'like' : 'nope') : hintSide === 'like' ? 'nope' : 'like'; // erst zufällig, dann im Wechsel
  hintCount++;
  const dir = hintSide === 'like' ? 1 : -1;
  const btn = hintSide === 'like' ? els.like : els.nope;
  els.views.swipe.dataset.hint = hintSide;
  setStamps(card, dir * SWIPE_THRESHOLD * 0.7);
  if (!matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    hintAnims.push(
      btn.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(.94)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
        { duration: HINT_MS, easing: 'ease-in-out' }
      ),
      card.animate(
        [{ transform: 'none' }, { transform: `translateX(${dir * 13}px)`, offset: 0.4 }, { transform: 'none' }],
        { duration: HINT_MS, easing: 'ease-in-out' }
      )
    );
  }
  hintTimer = setTimeout(() => {
    hintTimer = 0; // abgelaufen: nur noch aufräumen
    for (const a of hintAnims) a.cancel();
    hintAnims = [];
    const c = topCard();
    if (c) setStamps(c, 0);
    delete els.views.swipe.dataset.hint;
  }, HINT_MS);
}
function hintActivity() {
  hintIdle = 0;
  hintGap = 0;
  hintCount = 0;
  cancelHint();
}
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) {
  document.addEventListener(ev, hintActivity, { capture: true, passive: true });
}
setInterval(() => {
  if (hintBlocked()) {
    hintIdle = 0; // Dialog, Menü, anderer Tab …: die Wartezeit beginnt danach neu
    return;
  }
  if (hintTimer) return;
  hintIdle++;
  hintGap++;
  if (hintIdle >= HINT_IDLE_SECS && hintCount < HINT_MAX && (hintCount === 0 || hintGap >= HINT_GAP_SECS)) {
    hintGap = 0;
    playHint();
  }
}, 1000);

// ---------- Einwilligung zur anonymen Statistik ----------
// Vor der Einwilligung geht nichts raus (supa.js: enabled()). Beide Knöpfe gleich groß, kein Vorauswählen.
// Schließen ohne Antwort (Esc, Hintergrund) gilt als „noch nicht entschieden“: beim nächsten Besuch wird wieder gefragt.
function askConsent() {
  const box = $('consent');
  const intro = $('intro');
  if (!intro.hidden) { // erst nach der Kurzanleitung
    const mo = new MutationObserver(() => { if (intro.hidden) { mo.disconnect(); askConsent(); } });
    mo.observe(intro, { attributes: true, attributeFilter: ['hidden'] });
    return;
  }
  const prevFocus = document.activeElement;
  box.hidden = false;
  $('consent-yes').focus();
  const close = (answer) => {
    if (answer != null) setEnabled(answer);
    box.hidden = true;
    box.removeEventListener('click', backdrop);
    document.removeEventListener('keydown', key, true);
    if (prevFocus && prevFocus.focus) prevFocus.focus();
  };
  const backdrop = (e) => { if (e.target === box) close(null); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(null); }
    else if (['ArrowLeft', 'ArrowRight', 'z', 'Backspace'].includes(e.key)) e.stopPropagation(); // nicht im Hintergrund swipen
  };
  $('consent-yes').onclick = () => close(true);
  $('consent-no').onclick = () => close(false);
  box.addEventListener('click', backdrop);
  document.addEventListener('keydown', key, true);
}

// ---------- Kurzanleitung beim ersten Besuch ----------
// Kommt genau einmal: der Schlüssel wird schon beim Anzeigen gesetzt, nicht erst beim Schließen.
const INTRO_KEY = 'swipe-intro';
function showIntro() {
  try {
    if (localStorage.getItem(INTRO_KEY)) return;
    localStorage.setItem(INTRO_KEY, '1');
  } catch { return; } // ohne Speicher lieber nie zeigen als bei jedem Besuch
  const box = $('intro');
  const ok = $('intro-ok');
  const prevFocus = document.activeElement;
  box.hidden = false;
  ok.focus();
  const close = () => {
    box.hidden = true;
    box.removeEventListener('click', backdrop);
    ok.removeEventListener('click', close);
    document.removeEventListener('keydown', key, true);
    if (prevFocus && prevFocus.focus) prevFocus.focus();
  };
  const backdrop = (e) => { if (e.target === box) close(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (['ArrowLeft', 'ArrowRight', 'z', 'Backspace'].includes(e.key)) e.stopPropagation(); // nicht im Hintergrund swipen
  };
  ok.addEventListener('click', () => {
    const r = ok.getBoundingClientRect();
    foodBurst(r.left + r.width / 2, r.top + r.height / 2);
    close();
  });
  box.addEventListener('click', backdrop);
  document.addEventListener('keydown', key, true);
}

// ---------- Start ----------
// Statistik nur, wenn eingerichtet (config.json mit Supabase): Links zeigen und einmal um Einwilligung bitten
config().then((c) => {
  // merken, damit theme-init.js 📊 beim nächsten Mal sofort zeigt (kein Nachrutschen der Kopfzeile)
  try { if (c) localStorage.setItem('swipe-supa', '1'); else localStorage.removeItem('swipe-supa'); } catch {}
  if (!c) { delete document.documentElement.dataset.supa; return; }
  $('stats-link').hidden = false;
  $('stats-btn').hidden = false;
  if (!asked()) askConsent();
});
showIntro();
detectLocation();
buildDayStrip();
const fromHash = location.hash.slice(1);
selectDate(isValidISO(fromHash) ? fromHash : todayBerlin());
