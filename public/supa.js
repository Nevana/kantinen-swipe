// Anonyme Statistik über Supabase: ohne SDK, nur fetch auf die Datenbank-Funktionen (supabase/schema.sql).
// Ist config.json leer ({}, keine SUPABASE_*-Variablen beim Bauen) oder fehlt, bleibt alles aus, die App läuft wie vorher.
// Gesendet wird nie eine Geräte-ID oder etwas Persönliches: nur Gericht, Bewertung, Spielstand und ein freiwilliger Spitzname.
// Gesendet wird erst nach Einwilligung (Dialog in der App oder Schalter auf der Statistikseite).

export const CONSENT_KEY = 'swipe-stats'; // 'ja' = Einwilligung, 'aus' = abgelehnt, fehlt = noch nicht gefragt (nichts senden)
export const NICK_KEY = 'swipe-nick'; // freiwilliger Spitzname für die Bestenliste
export const CATEGORIES = ['Hauptgericht', 'Suppe', 'Salat', 'Beilage', 'Dessert', 'Snack', 'Getränk'];
const DIETS = ['vegan', 'vegetarisch', 'fisch', 'fleisch'];
const NICK_RE = /^[A-Za-z0-9ÄÖÜäöüß _.-]{2,16}$/; // wie in schema.sql

/** Spitzname bereinigen: Leerraum zusammenfassen; ungültig oder leer -> null. */
export function cleanNick(s) {
  const n = String(s ?? '').replace(/\s+/g, ' ').trim();
  return NICK_RE.test(n) ? n : null;
}

/** config.json prüfen: { url: 'https://….supabase.co', key: '…' } -> { url, key } oder null. */
export function parseConfig(c) {
  if (!c || typeof c.url !== 'string' || typeof c.key !== 'string' || !c.key.trim()) return null;
  let u;
  try { u = new URL(c.url); } catch { return null; }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return null;
  return { url: u.origin, key: c.key.trim() };
}

/** Header für die REST-API. Neue Schlüssel (sb_publishable_…) nur als apikey, alte anon-JWTs zusätzlich als Bearer. */
export function headersFor(key) {
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}

/** Bewertung eines Gerichts als Parameter für submit_vote; null, wenn das Gericht nicht passt (z. B. unbekannte Kategorie). */
export function votePayload(dish, { date, location, verdict }) {
  if (!dish || !CATEGORIES.includes(dish.category) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^[a-z]{2,12}$/.test(location || '')) return null;
  const dishName = String(dish.name || '').trim().slice(0, 200);
  const restaurant = String(dish.restaurantName || '').trim().slice(0, 80);
  if (!dishName || !restaurant) return null;
  const kcal = Number.isFinite(dish.kcal) && dish.kcal >= 0 && dish.kcal <= 5000 ? Math.round(dish.kcal) : null;
  return {
    p_menu_date: date, p_location: location, p_restaurant: restaurant, p_dish: dishName, p_category: dish.category,
    p_diet: DIETS.includes(dish.diet) ? dish.diet : null, p_kcal: kcal, p_liked: verdict === 'like',
  };
}

/** Spielrunde als Parameter für submit_round; null bei 0 Punkten (nichts einzutragen). */
export function roundPayload({ score, caught, maxCombo, lv }, seconds, nick, location) {
  if (!(score > 0) || !(caught > 0)) return null;
  return {
    p_score: score, p_caught: caught, p_max_combo: maxCombo, p_level: lv + 1,
    p_duration_s: Math.min(7200, Math.max(1, Math.round(seconds))),
    p_nickname: cleanNick(nick), p_location: /^[a-z]{2,12}$/.test(location || '') ? location : null,
  };
}

export function enabled() {
  try { return localStorage.getItem(CONSENT_KEY) === 'ja'; } catch { return false; }
}
/** Schon gefragt (ja oder nein)? Ohne Speicher: so tun als ob, damit der Dialog nicht bei jedem Besuch kommt. */
export function asked() {
  try { return localStorage.getItem(CONSENT_KEY) != null; } catch { return true; }
}
export function setEnabled(on) {
  try { localStorage.setItem(CONSENT_KEY, on ? 'ja' : 'aus'); } catch {}
}
export function nick() {
  try { return cleanNick(localStorage.getItem(NICK_KEY)); } catch { return null; }
}
export function setNick(n) {
  const c = cleanNick(n);
  try { if (c) localStorage.setItem(NICK_KEY, c); else localStorage.removeItem(NICK_KEY); } catch {}
  return c;
}

let cfg = null;
/** Lädt config.json einmal. Ergebnis: { url, key } oder null (Statistik nicht eingerichtet). */
export function config() {
  cfg ??= fetch('config.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then(parseConfig)
    .catch(() => null);
  return cfg;
}

/**
 * Ruft eine Datenbank-Funktion auf. Gibt das JSON-Ergebnis zurück oder null (aus, nicht eingerichtet, Fehler).
 * Fehler landen nie beim Nutzer: Statistik ist Beiwerk.
 * read: true für Abfragen, die auch bei abgeschalteter Statistik laufen dürfen (es wird nichts gespeichert).
 */
export async function rpc(name, body = {}, { read = false } = {}) {
  if (!read && !enabled()) return null;
  const c = await config();
  if (!c) return null;
  try {
    const r = await fetch(`${c.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: headersFor(c.key), body: JSON.stringify(body), keepalive: !read });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

// Werktage in Folge mit mindestens einer Bewertung (swipe:YYYY-MM-DD). Heute ohne Bewertung bricht die Serie noch nicht.
export function streak(hasDay, today) {
  const d = new Date(today + 'T12:00:00Z');
  const iso = () => d.toISOString().slice(0, 10);
  const back = () => { do d.setUTCDate(d.getUTCDate() - 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6); };
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  if (!hasDay(iso())) back();
  let n = 0;
  while (hasDay(iso()) && n < 1000) { n++; back(); }
  return n;
}
