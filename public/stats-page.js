// Statistik-Dashboard: liest die Summen aus Supabase (public_stats) und zeichnet sie als SVG/HTML-Diagramme, ohne Bibliothek.
// Farben kommen aus den CSS-Variablen der Seite (Farbthema, Hell/Dunkel). Like und Nope unterscheiden sich zusätzlich durch Schraffur.
// Persönliches (Serie) rechnet nur der Browser.
import { rpc, config, enabled, asked, setEnabled, streak } from './supa.js';
import './pull-refresh.js'; // Runterziehen lädt neu, wie in der App

const LOCS = [['', 'Alle'], ['ffm', 'Frankfurt'], ['dus', 'Düsseldorf'], ['han', 'Hannover']];
const DIET_NAMES = { vegan: '🌱 Vegan', vegetarisch: '🥕 Vegetarisch', fisch: '🐟 Fisch', fleisch: '🍖 Fleisch' };
const REFRESH_MS = 60_000;
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('de-DE');
const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const boardFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });
const dateOf = (ts) => boardFmt.format(new Date(ts));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const asDay = (iso) => new Date(iso + 'T12:00:00Z');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
function S(tag, attrs = {}, parent = null, text = null) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  parent?.append(e);
  return e;
}
// 1, 2, 2,5, 5 × 10^n: runde Achsenmaxima
function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}
let uid = 0;
// Ein SVG in passender Breite (Diagramme werden bei Größenänderung neu gezeichnet), mit Schraffur für Nope
function frame(box, label) {
  box.replaceChildren();
  const w = Math.max(240, Math.floor(box.clientWidth || 300));
  const h = Number(box.dataset.h) || 200;
  const svg = S('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', 'aria-label': label });
  const id = `hatch${++uid}`;
  const pat = S('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, S('defs', {}, svg));
  S('rect', { width: 6, height: 6, class: 'f-nope-soft' }, pat);
  S('line', { x1: 0, y1: 0, x2: 0, y2: 6, class: 's-nope', 'stroke-width': 3 }, pat);
  box.append(svg);
  return { svg, w, h, hatch: `url(#${id})` };
}
// Balken mit abgerundeter Oberkante (4 px), unten bündig auf der Grundlinie
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function empty(box, text = 'Noch keine Daten.') {
  box.replaceChildren(el('p', 'muted chart-empty', text));
}

// ---------- Tooltip ----------
const tip = $('tip');
function showTip(e, lines) {
  tip.replaceChildren(...lines.filter(Boolean).map((l, i) => el(i ? 'span' : 'b', null, l)));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  const x = Math.min(Math.max(8, e.clientX - r.width / 2), innerWidth - r.width - 8);
  const y = e.clientY - r.height - 14 < 8 ? e.clientY + 18 : e.clientY - r.height - 14;
  tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function hideTip() { tip.hidden = true; }
addEventListener('scroll', hideTip, { passive: true });
function hover(target, lines, onEnter, onLeave) {
  const show = (e) => { onEnter?.(); showTip(e, lines()); };
  target.addEventListener('pointerenter', show);
  target.addEventListener('pointermove', show);
  target.addEventListener('pointerdown', show); // Touch: Antippen zeigt den Wert
  target.addEventListener('pointerleave', () => { onLeave?.(); hideTip(); });
}

// ---------- Diagramme ----------
/**
 * Säulendiagramm. series: [{ values, cls ('f-like' | 'f-accent' | 'hatch' für Nope) }], gestapelt oder nebeneinander.
 * labels: x-Beschriftungen (jede `every`-te wird gezeigt), tipLines(i): Zeilen für den Tooltip.
 */
function columns(box, { labels, series, stacked = false, every = 1, tipLines, label, yFmt = (v) => nf.format(v) }) {
  const { svg, w, h, hatch } = frame(box, label);
  const n = labels.length;
  const totals = labels.map((_, i) => (stacked ? series.reduce((s, x) => s + x.values[i], 0) : Math.max(...series.map((x) => x.values[i]))));
  const max = niceMax(Math.max(...totals));
  const m = { l: 34, r: 6, t: 10, b: 24 };
  const pw = w - m.l - m.r, ph = h - m.t - m.b;
  const y = (v) => m.t + ph - (v / max) * ph;
  for (const t of [0, max / 2, max]) {
    S('line', { x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: t ? 'grid' : 'axis' }, svg);
    S('text', { x: m.l - 6, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, svg, yFmt(t));
  }
  const col = pw / n;
  const groupW = Math.min(col * 0.74, 48);
  const hl = S('rect', { class: 'hl', y: m.t, height: ph, width: col, rx: 4, visibility: 'hidden' }, svg);
  const fillOf = (s) => (s.cls === 'hatch' ? { class: 'bar-nope', fill: hatch } : { class: s.cls });
  labels.forEach((lab, i) => {
    const x0 = m.l + i * col + (col - groupW) / 2;
    if (stacked) {
      let base = 0;
      const vis = series.filter((s) => s.values[i] > 0);
      vis.forEach((s, j) => {
        const v = s.values[i];
        const top = j === vis.length - 1;
        const y1 = y(base + v), hh = y(base) - y1 - (j > 0 ? 2 : 0); // 2 px Fuge zwischen Segmenten
        if (hh > 0) S('path', { d: top ? barPath(x0, y1, groupW, hh) : `M${x0},${y1}h${groupW}v${hh}h${-groupW}Z`, ...fillOf(s) }, svg);
        base += v;
      });
    } else {
      const bw = (groupW - (series.length - 1) * 2) / series.length;
      series.forEach((s, k) => {
        const v = s.values[i];
        S('path', { d: barPath(x0 + k * (bw + 2), y(v), bw, y(0) - y(v)), ...fillOf(s) }, svg);
      });
    }
    if (i % every === 0) S('text', { x: m.l + i * col + col / 2, y: h - 6, class: 'tick', 'text-anchor': 'middle' }, svg, lab);
    const hit = S('rect', { x: m.l + i * col, y: m.t, width: col, height: ph + m.b, fill: 'transparent' }, svg);
    hover(hit, () => tipLines(i), () => { hl.setAttribute('x', m.l + i * col); hl.setAttribute('visibility', 'visible'); }, () => hl.setAttribute('visibility', 'hidden'));
  });
}

// Linie mit Punkten und optionaler Referenzlinie (gestrichelt)
// Linie mit Fläche, optionaler Referenzlinie (gestrichelt) und Tooltip je Punkt
function line(box, { labels, values, ref, label, yFmt, tipLines, max: fixedMax }) {
  const { svg, w, h } = frame(box, label);
  const n = labels.length;
  const max = fixedMax ?? niceMax(Math.max(...values, ref ?? 0) * 1.1);
  const m = { l: 38, r: 12, t: 12, b: 24 };
  const pw = w - m.l - m.r, ph = h - m.t - m.b;
  const x = (i) => m.l + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => m.t + ph - (v / max) * ph;
  for (const t of [0, max / 2, max]) {
    S('line', { x1: m.l, x2: w - m.r, y1: y(t), y2: y(t), class: t ? 'grid' : 'axis' }, svg);
    S('text', { x: m.l - 6, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, svg, yFmt(t));
  }
  if (ref != null) S('line', { x1: m.l, x2: w - m.r, y1: y(ref), y2: y(ref), class: 'ref' }, svg);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
  if (n > 1) S('path', { d: `${d}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`, class: 'area' }, svg);
  S('path', { d, class: 'line' }, svg);
  const every = Math.ceil(n / Math.max(2, Math.floor(pw / 56)));
  values.forEach((v, i) => {
    const dot = S('circle', { cx: x(i), cy: y(v), r: 4, class: 'dot' }, svg);
    // Beschriftung jede every-te Stelle und am Ende, ohne dass sich die letzten beiden überlappen
    if (i === n - 1 || (i % every === 0 && n - 1 - i >= every * 0.7)) S('text', { x: x(i), y: h - 6, class: 'tick', 'text-anchor': 'middle' }, svg, labels[i]);
    const hw = Math.max(16, pw / n);
    const hit = S('rect', { x: x(i) - hw / 2, y: m.t, width: hw, height: ph + m.b, fill: 'transparent' }, svg);
    hover(hit, () => tipLines(i), () => dot.setAttribute('r', 6), () => dot.setAttribute('r', 4));
  });
}

// Ringdiagramm mit Summe in der Mitte und Legende (Name, Anteil). Farben: feste Reihenfolge .c1 … .c4
function donut(box, { slices, label, center, tipLines }) {
  box.replaceChildren();
  const total = slices.reduce((a, s) => a + s.value, 0);
  const size = 150, r = 62, sw = 22, c = 2 * Math.PI * r;
  const svg = S('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: 'img', 'aria-label': label, class: 'donut' });
  let off = 0;
  const gap = slices.length > 1 ? 2 : 0; // Flächenlücke zwischen den Stücken
  slices.forEach((sl, i) => {
    const len = (sl.value / total) * c;
    const arc = S('circle', {
      cx: size / 2, cy: size / 2, r, fill: 'none', class: `arc c${(i % 4) + 1}`, 'stroke-width': sw,
      'stroke-dasharray': `${Math.max(0, len - gap)} ${c}`, 'stroke-dashoffset': -off, transform: `rotate(-90 ${size / 2} ${size / 2})`,
    }, svg);
    hover(arc, () => tipLines(i));
    off += len;
  });
  S('text', { x: size / 2, y: size / 2 + 2, class: 'donut-value', 'text-anchor': 'middle' }, svg, center);
  S('text', { x: size / 2, y: size / 2 + 20, class: 'donut-sub', 'text-anchor': 'middle' }, svg, 'Bewertungen');
  const legend = el('ul', 'donut-legend');
  slices.forEach((sl, i) => {
    const li = el('li');
    const k = el('span', `key c${(i % 4) + 1}`);
    k.setAttribute('aria-hidden', 'true');
    li.append(k, el('span', 'donut-name', sl.label), el('b', null, `${pct(sl.value, total)} %`));
    hover(li, () => tipLines(i));
    legend.append(li);
  });
  box.append(svg, legend);
}

function sparkline(values) {
  const w = 120, h = 34;
  const svg = S('svg', { viewBox: `0 0 ${w} ${h}`, class: 'spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
  const max = Math.max(...values, 1);
  const x = (i) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v) => h - 3 - (v / max) * (h - 6);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  S('path', { d: `${d}L${w},${h}L0,${h}Z`, class: 'area' }, svg);
  S('path', { d, class: 'line', 'vector-effect': 'non-scaling-stroke' }, svg);
  return svg;
}

// Heatmap Wochentag × Stunde (HTML-Raster, Farbe = Akzent in fünf Stufen)
// Waagerechte Anteilsbalken (Like-Quote), Wert und Anzahl als Text, Referenzstrich bei 50 %
function hbars(box, rows) {
  if (!rows.length) return empty(box);
  box.replaceChildren(...rows.map((r) => {
    const row = el('div', 'hbar');
    const track = el('span', 'hbar-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'hbar-fill');
    fill.style.width = `${r.share}%`;
    track.append(fill, el('span', 'hbar-mid'));
    const lab = el('span', 'hbar-label', r.label);
    lab.title = r.label;
    row.append(lab, track, el('span', 'hbar-value', `${r.share} %`), el('span', 'hbar-n muted', `(${nf.format(r.total)})`));
    hover(row, () => [r.label, `${r.share} % Likes`, `${nf.format(r.likes)} von ${nf.format(r.total)} Bewertungen`]);
    return row;
  }));
}

// ---------- Panels ----------
let data = null, board = 'week', rateBy = 'cats';
const BOARD_MAX = 5; // Tablett-Rush: nur die besten fünf je Zeitraum
function kpis() {
  const t = data.totals || {};
  const daily = data.daily || [];
  const votesDaily = daily.map((d) => d.likes + d.nopes);
  // Ältere Datenbank ohne totals.best: Rekord aus der Bestenliste
  const best = t.best ?? data.leaderboard?.all?.[0]?.score ?? null;
  const tiles = [
    ['Bewertungen · 30 Tage', nf.format(t.votes || 0), t.today != null ? `heute ${nf.format(t.today)}` : '', votesDaily],
    ['Like-Quote', `${pct(t.likes || 0, t.votes || 0)} %`, `${nf.format(t.likes || 0)} Likes`, daily.filter((d) => d.likes + d.nopes).map((d) => pct(d.likes, d.likes + d.nopes))],
    ['Spiele · 30 Tage', nf.format(t.rounds || 0), t.roundsToday != null ? `heute ${nf.format(t.roundsToday)}` : '', daily.map((d) => d.rounds)],
    ['Rekord', best != null ? nf.format(best) : '–', t.avgScore != null ? `Ø ${nf.format(t.avgScore)} Punkte` : 'Punkte', null],
  ];
  $('kpis').replaceChildren(...tiles.map(([label, value, sub, spark]) => {
    const k = el('div', 'kpi');
    k.append(el('span', 'kpi-label', label), el('b', 'kpi-value', value), el('span', 'kpi-sub', sub));
    if (spark && spark.some((v) => v > 0)) {
      // Erst ab dem ersten Tag mit Daten (mindestens eine Woche), sonst ist die Linie bei wenig Daten nur flach
      const first = spark.findIndex((v) => v > 0);
      k.append(sparkline(spark.slice(Math.max(0, Math.min(first, spark.length - 7)))));
    }
    return k;
  }));
}
function renderBoard() {
  const boards = data?.leaderboard || {};
  // Ältere Datenbank ohne Monatsliste: Tab ausblenden statt leer zeigen
  const month = document.querySelector('[data-board="month"]');
  month.hidden = !('month' in boards);
  if (month.hidden && board === 'month') board = 'week';
  for (const b of document.querySelectorAll('[data-board]')) b.setAttribute('aria-pressed', String(b.dataset.board === board));
  const list = (boards[board] || []).slice(0, BOARD_MAX);
  const ol = $('stats-board');
  if (!list.length) { ol.replaceChildren(el('li', 'muted chart-empty', 'Noch keine Runden. 🎮 in der App starten!')); return; }
  const top = list[0].score || 1;
  ol.replaceChildren(...list.map((r, i) => {
    const li = el('li', i < 3 ? `podium p${i + 1}` : null);
    const bar = el('span', 'board-bar');
    bar.style.width = `${Math.max(4, (r.score / top) * 100)}%`;
    bar.setAttribute('aria-hidden', 'true');
    const main = el('span', 'board-main');
    // Keine Namen: Stufe und Tag der Runde
    main.append(el('span', 'board-name', `Stufe ${r.level} · ${dateOf(r.created_at)}`), bar);
    li.append(el('span', 'board-rank', ['🥇', '🥈', '🥉'][i] || `${i + 1}`), main, el('span', 'board-score', nf.format(r.score)));
    li.setAttribute('aria-label', `Platz ${i + 1}: ${r.score} Punkte, Stufe ${r.level}, ${dateOf(r.created_at)}`);
    return li;
  }));
}
function dishList(ol, rows, flop) {
  if (!rows.length) { ol.replaceChildren(el('li', 'muted chart-empty', 'Diese Woche noch keine Bewertungen.')); return; }
  const max = Math.max(...rows.map((r) => r.likes + r.nopes));
  ol.replaceChildren(...rows.map((r, i) => {
    const li = el('li');
    const main = el('div', 'dish');
    main.append(el('span', 'dish-name', r.dish), el('span', 'dish-where muted', r.restaurant));
    const split = el('span', 'split');
    split.setAttribute('aria-hidden', 'true');
    split.style.width = `${Math.max(12, ((r.likes + r.nopes) / max) * 100)}%`;
    const a = el('span', 'split-like'); a.style.flexGrow = r.likes;
    const b = el('span', 'split-nope'); b.style.flexGrow = r.nopes;
    split.append(...[r.likes && a, r.nopes && b].filter(Boolean)); // leere Seite weglassen, sonst bleibt ein Strich
    main.append(split);
    li.append(el('span', 'dish-rank', String(i + 1)), main, el('span', 'dish-count', flop ? `✗ ${r.nopes}` : `♥ ${r.likes}`));
    li.setAttribute('aria-label', `${r.dish}, ${r.restaurant}: ${r.likes} Likes, ${r.nopes} Nopes`);
    return li;
  }));
}

function renderRate() {
  for (const b of document.querySelectorAll('[data-rate]')) b.setAttribute('aria-pressed', String(b.dataset.rate === rateBy));
  const rate = (rows, name) => rows.map((c) => ({ label: name(c), share: pct(c.likes, c.total), likes: c.likes, total: c.total }));
  // Bistro ohne Stadt; bei „Alle“ mit Standortkürzel davor
  const city = /^(Frankfurt|Düsseldorf|Hannover)\s+/;
  const rows = {
    cats: () => rate(data.categories || [], (c) => c.category),
    diets: () => rate(data.diets || [], (c) => DIET_NAMES[c.diet] || c.diet),
    rest: () => rate(data.restaurants || [], (c) => `${loc ? '' : `${(c.location || '').toUpperCase()} · `}${c.restaurant.replace(city, '')}`).slice(0, 8),
  }[rateBy]();
  hbars($('stats-rate'), rows);
}

function render() {
  if (!data) return;
  hideTip();
  kpis();
  const daily = data.daily || [];
  // Fehlt der Tagesverlauf ganz, läuft die Datenbank noch mit einem älteren Schema
  const none = 'daily' in data ? 'Noch keine Bewertungen in den letzten 30 Tagen.' : 'Erscheint nach dem nächsten Datenbank-Update.';
  if (daily.some((d) => d.likes + d.nopes > 0)) {
    columns($('ch-daily'), {
      label: 'Bewertungen pro Tag, Likes und Nopes', stacked: true, every: 7,
      labels: daily.map((d) => shortFmt.format(asDay(d.day))),
      series: [{ values: daily.map((d) => d.likes), cls: 'f-like' }, { values: daily.map((d) => d.nopes), cls: 'hatch' }],
      tipLines: (i) => { const d = daily[i]; return [dayFmt.format(asDay(d.day)), `♥ ${d.likes} Likes`, `✗ ${d.nopes} Nopes`, `${pct(d.likes, d.likes + d.nopes)} % Likes`]; },
    });
  } else empty($('ch-daily'), none);
  const voted = daily.filter((d) => d.likes + d.nopes > 0);
  if (voted.length) {
    line($('ch-trend'), {
      label: 'Like-Quote je Tag', ref: 50, max: 100, yFmt: (v) => `${Math.round(v)} %`,
      labels: voted.map((d) => shortFmt.format(asDay(d.day))), values: voted.map((d) => pct(d.likes, d.likes + d.nopes)),
      tipLines: (i) => { const d = voted[i]; return [dayFmt.format(asDay(d.day)), `${pct(d.likes, d.likes + d.nopes)} % Likes`, `${d.likes + d.nopes} Bewertungen`]; },
    });
  } else empty($('ch-trend'), none);
  const diets = (data.diets || []).filter((d) => d.total > 0);
  if (diets.length) {
    const total = diets.reduce((a, d) => a + d.total, 0);
    donut($('ch-diet'), {
      label: 'Bewertungen nach Ernährung', center: nf.format(total),
      slices: diets.map((d) => ({ label: DIET_NAMES[d.diet] || d.diet, value: d.total })),
      tipLines: (i) => { const d = diets[i]; return [DIET_NAMES[d.diet] || d.diet, `${pct(d.total, total)} % der Bewertungen`, `${nf.format(d.total)} Bewertungen, ${pct(d.likes, d.total)} % Likes`]; },
    });
  } else empty($('ch-diet'));
  const mini = (label, v) => { const m = el('div', 'mini'); m.append(el('span', null, label), el('b', null, v != null ? `${nf.format(v)} kcal` : '–')); return m; };
  $('kcal-avg').replaceChildren(mini('Ø gelikt', data.kcal?.liked), mini('Ø abgelehnt', data.kcal?.noped));

  renderBoard();
  dishList($('stats-top'), (data.topDishes || []).slice(0, 5), false);
  dishList($('stats-flop'), (data.flopDishes || []).slice(0, 3), true);
  renderRate();

  const bins = data.kcalBins || [];
  if (bins.length) {
    columns($('ch-kcal'), {
      label: 'Likes und Nopes nach Kalorien',
      labels: bins.map((b) => (b.bin >= 1600 ? '1600+' : String(b.bin))),
      series: [{ values: bins.map((b) => b.likes), cls: 'f-like' }, { values: bins.map((b) => b.nopes), cls: 'hatch' }],
      tipLines: (i) => { const b = bins[i]; return [b.bin >= 1600 ? 'ab 1600 kcal' : `${b.bin}–${b.bin + 199} kcal`, `♥ ${b.likes} Likes`, `✗ ${b.nopes} Nopes`, `${pct(b.likes, b.likes + b.nopes)} % Likes`]; },
    });
  } else empty($('ch-kcal'), 'kcalBins' in data ? 'Noch keine Bewertungen mit Kalorien.' : 'Erscheint nach dem nächsten Datenbank-Update.');
}

// ---------- Laden, Auffrischen ----------
let loc = '', loading = false, lastLoad = 0;
async function load(quiet = false) {
  if (loading) return;
  loading = true;
  // Zuletzt gesehene Zahlen dieses Standorts sofort zeigen (kein „Lade …“-Aufblitzen beim Zurückkommen), dann frisch laden
  const cacheKey = `swipe-stats-cache:${loc || 'alle'}`;
  if (!quiet) {
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(cacheKey)); } catch {}
    if (cached) { data = cached; show(); quiet = true; }
    else if (!data) { $('stats-state').hidden = false; $('stats-state').textContent = 'Lade Statistik …'; }
  }
  $('stats-refresh').classList.add('spin');
  const res = await rpc('public_stats', { p_location: loc || null }, { read: true });
  loading = false;
  $('stats-refresh').classList.remove('spin');
  if (!res) {
    if (quiet && data) return; // alte Zahlen stehen lassen
    $('stats-content').hidden = true;
    $('stats-state').hidden = false;
    $('stats-state').textContent = 'Die Statistik ist gerade nicht erreichbar. Bitte später nochmal versuchen.';
    return;
  }
  data = res;
  try { sessionStorage.setItem(cacheKey, JSON.stringify(res)); } catch {}
  lastLoad = new Date();
  $('stats-live').textContent = `Live · aktualisiert ${timeFmt.format(lastLoad)}`;
  show();
}
function show() {
  $('stats-state').hidden = true;
  $('stats-content').hidden = false;
  render();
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
function storedLoc() {
  try { const l = localStorage.getItem('swipe-location'); return LOCS.some(([id]) => id === l) ? l : ''; } catch { return ''; }
}
function syncConsent(msg) {
  $('optout').checked = enabled();
  $('consent-panel').hidden = asked();
  if (msg) $('consent-msg').textContent = msg;
}

async function start() {
  renderStreak();
  const c = await config();
  if (!c) {
    $('stats-state').textContent = 'Die Statistik ist für diese Seite noch nicht eingerichtet.';
    $('stats-refresh').hidden = true;
    return;
  }
  loc = storedLoc();
  const nav = $('stats-locs');
  for (const [id, name] of LOCS) {
    const b = el('button', 'cat-btn stats-loc', name);
    b.type = 'button';
    b.dataset.loc = id;
    b.setAttribute('aria-pressed', String(id === loc));
    b.addEventListener('click', () => {
      loc = id;
      for (const x of nav.children) x.setAttribute('aria-pressed', String(x.dataset.loc === loc));
      load();
    });
    nav.append(b);
  }
  for (const b of document.querySelectorAll('[data-board]')) b.addEventListener('click', () => { board = b.dataset.board; renderBoard(); });
  for (const b of document.querySelectorAll('[data-rate]')) b.addEventListener('click', () => { rateBy = b.dataset.rate; if (data) renderRate(); });
  $('stats-refresh').addEventListener('click', () => load(true));

  // Einwilligung und Abschalten
  const opt = $('optout');
  $('optout-row').hidden = false;
  try { localStorage.removeItem('swipe-nick'); } catch {} // früherer Spitzname: wird nicht mehr verwendet
  syncConsent();
  $('consent-yes').addEventListener('click', () => { setEnabled(true); syncConsent('Danke! Ab jetzt zählen deine Bewertungen und Spiele anonym mit.'); });
  $('consent-no').addEventListener('click', () => { setEnabled(false); syncConsent('Okay, dieses Gerät sendet nichts.'); });
  opt.addEventListener('change', () => {
    setEnabled(opt.checked);
    syncConsent(opt.checked ? 'Danke! Bewertungen und Spiele zählen anonym mit.' : 'Abgeschaltet. Dieses Gerät sendet nichts mehr.');
  });

  // Neu zeichnen bei anderer Breite
  let w = 0, raf = 0;
  new ResizeObserver(([e]) => {
    const nw = Math.round(e.contentRect.width);
    if (nw === w) return;
    w = nw;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }).observe($('stats-content'));
  // Jede Minute auffrischen, solange die Seite sichtbar ist
  setInterval(() => { if (!document.hidden) load(true); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastLoad > REFRESH_MS) load(true); });
  await load();
}
start();
