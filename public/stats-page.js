// Statistikseite: liest die Summen aus Supabase (public_stats) und zeigt sie an. Persönliches (Serie) rechnet nur der Browser.
import { rpc, config, enabled, setEnabled, nick, setNick, cleanNick, streak } from './supa.js';

const LOCS = [['', 'Alle'], ['ffm', 'Frankfurt'], ['dus', 'Düsseldorf'], ['han', 'Hannover']];
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const DIET_NAMES = { vegan: '🌱 Vegan', vegetarisch: '🥕 Vegetarisch', fisch: '🐟 Fisch', fleisch: '🍖 Fleisch' };
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('de-DE');
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------- Deine Serie (nur lokal) ----------
function localDays() {
  const days = new Set();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const m = /^swipe:(\d{4}-\d{2}-\d{2})$/.exec(k || '');
      if (!m) continue;
      const obj = JSON.parse(localStorage.getItem(k));
      if (obj?.decisions && Object.keys(obj.decisions).length) days.add(m[1]);
    }
  } catch {}
  return days;
}
function renderStreak() {
  const days = localDays();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
  const n = streak((x) => days.has(x), today);
  $('stats-streak').textContent = days.size
    ? `🔥 ${n} ${n === 1 ? 'Werktag' : 'Werktage'} in Folge geswiped · ${days.size} ${days.size === 1 ? 'Tag' : 'Tage'} insgesamt`
    : 'Noch nichts bewertet. Deine Serie startet mit dem ersten Swipe.';
}

// ---------- Darstellung ----------
function tiles(box, items) {
  box.replaceChildren(...items.map(([value, label]) => {
    const t = el('div', 'stats-tile');
    t.append(el('b', null, value), el('span', null, label));
    return t;
  }));
}
// Waagerechte Balken mit Beschriftung und Wert als Text (lesbar ohne Farbe, Werte direkt dran)
function bars(box, rows, { max, empty = 'Noch keine Daten.' } = {}) {
  if (!rows.length) { box.replaceChildren(el('p', 'muted stats-empty', empty)); return; }
  const top = max ?? Math.max(...rows.map((r) => r.value), 1);
  box.replaceChildren(...rows.map((r) => {
    const row = el('div', 'stats-bar');
    const fill = el('span', 'stats-bar-fill');
    fill.style.width = `${Math.max(0, Math.min(100, (r.value / top) * 100))}%`;
    const track = el('span', 'stats-bar-track');
    track.setAttribute('aria-hidden', 'true');
    track.append(fill);
    row.append(el('span', 'stats-bar-label', r.label), track, el('span', 'stats-bar-value', r.text));
    return row;
  }));
}
const pct = (likes, total) => (total ? Math.round((likes / total) * 100) : 0);

let data = null, board = 'week';
function renderBoard() {
  for (const b of document.querySelectorAll('[data-board]')) b.setAttribute('aria-pressed', String(b.dataset.board === board));
  const list = data?.leaderboard?.[board] || [];
  const ol = $('stats-board');
  if (!list.length) { ol.replaceChildren(el('li', 'muted stats-empty', 'Noch keine Runden. 🎮 in der App starten!')); return; }
  const me = nick()?.toLowerCase();
  ol.replaceChildren(...list.map((r, i) => {
    const li = el('li', r.name.toLowerCase() === me ? 'is-me' : null);
    li.append(el('span', 'stats-rank', ['🥇', '🥈', '🥉'][i] || `${i + 1}.`), el('span', 'stats-name', r.name),
      el('span', 'stats-score', `${nf.format(r.score)} P.`));
    return li;
  }));
}
function dishList(ol, rows, key) {
  if (!rows.length) { ol.replaceChildren(el('li', 'muted stats-empty', 'Diese Woche noch keine Bewertungen.')); return; }
  ol.replaceChildren(...rows.map((r) => {
    const li = el('li');
    const main = el('div', 'stats-dish');
    main.append(el('span', 'stats-dish-name', r.dish), el('span', 'stats-dish-where muted', r.restaurant));
    li.append(main, el('span', 'stats-dish-count', key === 'likes' ? `♥ ${r.likes}` : `✗ ${r.nopes}`));
    li.lastChild.setAttribute('aria-label', key === 'likes' ? `${r.likes} Likes, ${r.nopes} Nopes` : `${r.nopes} Nopes, ${r.likes} Likes`);
    return li;
  }));
}
function render() {
  const t = data.totals || {};
  tiles($('stats-totals'), [
    [nf.format(t.votes || 0), 'Bewertungen'],
    [`${pct(t.likes || 0, t.votes || 0)} %`, 'Likes'],
    [nf.format(t.rounds || 0), 'Spiele'],
  ]);
  renderBoard();
  dishList($('stats-top'), data.topDishes || [], 'likes');
  dishList($('stats-flop'), data.flopDishes || [], 'nopes');
  bars($('stats-cats'), (data.categories || []).map((c) => ({ label: c.category, value: pct(c.likes, c.total), text: `${pct(c.likes, c.total)} % (${c.total})` })), { max: 100 });
  bars($('stats-diets'), (data.diets || []).map((c) => ({ label: DIET_NAMES[c.diet] || c.diet, value: pct(c.likes, c.total), text: `${pct(c.likes, c.total)} % (${c.total})` })), { max: 100 });
  tiles($('stats-kcal'), [
    [data.kcal?.liked != null ? `${nf.format(data.kcal.liked)} kcal` : '–', 'Ø gelikte Gerichte'],
    [data.kcal?.noped != null ? `${nf.format(data.kcal.noped)} kcal` : '–', 'Ø abgelehnte'],
  ]);
  const wd = new Map((data.weekdays || []).map((x) => [x.day, x.n]));
  bars($('stats-weekdays'), wd.size ? WEEKDAYS.map((name, i) => ({ label: name, value: wd.get(i + 1) || 0, text: nf.format(wd.get(i + 1) || 0) })).filter((r, i) => i < 5 || r.value) : []);
  const hours = data.hours || [];
  const from = hours.length ? Math.min(...hours.map((h) => h.hour)) : 0, to = hours.length ? Math.max(...hours.map((h) => h.hour)) : -1;
  const hm = new Map(hours.map((h) => [h.hour, h.n]));
  const hourRows = [];
  for (let h = from; h <= to; h++) hourRows.push({ label: `${h} Uhr`, value: hm.get(h) || 0, text: nf.format(hm.get(h) || 0) });
  bars($('stats-hours'), hourRows);
  const runs = (data.nutrition || []).slice(-10);
  $('stats-nutrition-card').hidden = !runs.length;
  bars($('stats-nutrition'), runs.map((r) => ({
    label: dateFmt.format(new Date(r.day + 'T12:00:00Z')), value: r.median_kcal ?? 0,
    text: `${r.median_kcal ?? '–'} % · ${r.replaced} ersetzt`,
  })));
}

async function load(loc) {
  $('stats-state').hidden = false;
  $('stats-state').textContent = 'Lade Statistik …';
  const res = await rpc('public_stats', { p_location: loc || null }, { read: true });
  if (!res) {
    $('stats-content').hidden = true;
    $('stats-state').textContent = 'Die Statistik ist gerade nicht erreichbar. Bitte später nochmal versuchen.';
    return;
  }
  data = res;
  $('stats-state').hidden = true;
  $('stats-content').hidden = false;
  render();
}

function storedLoc() {
  try { const l = localStorage.getItem('swipe-location'); return LOCS.some(([id]) => id === l) ? l : ''; } catch { return ''; }
}

async function start() {
  renderStreak();
  const c = await config();
  if (!c) {
    $('stats-state').textContent = 'Die Statistik ist für diese Seite noch nicht eingerichtet.';
    return;
  }
  // Standort-Auswahl (Standard: der in der App gewählte)
  let loc = storedLoc();
  const nav = $('stats-locs');
  for (const [id, name] of LOCS) {
    const b = el('button', 'stats-loc', name);
    b.type = 'button';
    b.dataset.loc = id;
    b.setAttribute('aria-pressed', String(id === loc));
    b.addEventListener('click', () => {
      loc = id;
      for (const x of nav.children) x.setAttribute('aria-pressed', String(x.dataset.loc === loc));
      load(loc);
    });
    nav.append(b);
  }
  for (const b of document.querySelectorAll('[data-board]')) b.addEventListener('click', () => { board = b.dataset.board; renderBoard(); });

  // Spitzname und Abschalten
  const form = $('nick-form'), input = $('nick-input'), msg = $('nick-msg'), opt = $('optout');
  form.hidden = false;
  $('optout-row').hidden = false;
  input.value = nick() || '';
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    if (raw && !cleanNick(raw)) { msg.textContent = '2 bis 16 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt, Strich.'; return; }
    const saved = setNick(raw);
    input.value = saved || '';
    msg.textContent = saved ? `Gespeichert. Ab der nächsten Runde stehst du als „${saved}“ in der Liste.` : 'Gelöscht. Deine Runden zählen als „Anonym“.';
    renderBoard();
  });
  opt.checked = enabled();
  opt.addEventListener('change', () => {
    setEnabled(opt.checked);
    msg.textContent = opt.checked ? 'Danke! Bewertungen und Spiele zählen wieder mit.' : 'Abgeschaltet. Dieses Gerät sendet nichts mehr.';
  });
  await load(loc);
}
start();
