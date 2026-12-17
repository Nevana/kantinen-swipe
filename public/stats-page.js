// Statistik-Dashboard: liest die Summen aus Supabase (public_stats) und zeichnet sie als SVG/HTML-Diagramme, ohne Bibliothek.
// Farben kommen aus den CSS-Variablen der Seite (Farbthema, Hell/Dunkel). Like und Nope unterscheiden sich zusätzlich durch Schraffur.
// Persönliches (Serie) rechnet nur der Browser.
import { rpc, config, enabled, asked, setEnabled, nick, setNick, cleanNick, streak } from './supa.js';

const LOCS = [['', 'Alle'], ['ffm', 'Frankfurt'], ['dus', 'Düsseldorf'], ['han', 'Hannover']];
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const DIET_NAMES = { vegan: '🌱 Vegan', vegetarisch: '🥕 Vegetarisch', fisch: '🐟 Fisch', fleisch: '🍖 Fleisch' };
const REFRESH_MS = 60_000;
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('de-DE');
const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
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
function line(box, { labels, values, ref, label, yFmt, tipLines }) {
  const { svg, w, h } = frame(box, label);
  const n = labels.length;
  const max = niceMax(Math.max(...values, ref ?? 0) * 1.1);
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
    if (i % every === 0 || i === n - 1) S('text', { x: x(i), y: h - 6, class: 'tick', 'text-anchor': 'middle' }, svg, labels[i]);
    const hw = Math.max(16, pw / n);
    const hit = S('rect', { x: x(i) - hw / 2, y: m.t, width: hw, height: ph + m.b, fill: 'transparent' }, svg);
    hover(hit, () => tipLines(i), () => dot.setAttribute('r', 6), () => dot.setAttribute('r', 4));
  });
}

// Halbkreis-Anzeige für einen Anteil
function gauge(box, share, sub) {
  const { svg, w, h } = frame(box, `Like-Quote ${share} Prozent`);
  const r = Math.min(w / 2 - 12, h - 26), cx = w / 2, cy = h - 14;
  const arc = (a0, a1) => {
    const p = (a) => [cx + r * Math.cos(Math.PI * (1 - a)), cy - r * Math.sin(Math.PI * (1 - a))];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${x0},${y0}A${r},${r} 0 0 1 ${x1},${y1}`;
  };
  S('path', { d: arc(0, 1), class: 'gauge-track' }, svg);
  if (share > 0) S('path', { d: arc(0, Math.min(0.999, share / 100)), class: 'gauge-value' }, svg);
  S('text', { x: cx, y: cy - r * 0.3, class: 'gauge-num', 'text-anchor': 'middle' }, svg, `${share} %`);
  S('text', { x: cx, y: cy - 2, class: 'tick', 'text-anchor': 'middle' }, svg, sub);
}

// Mini-Verlauf in den Kennzahl-Kacheln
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
function heatmap(box, cells) {
  if (!cells.length) return empty(box);
  const map = new Map(cells.map((c) => [`${c.day}|${c.hour}`, c.n]));
  const hours = cells.map((c) => c.hour);
  const from = Math.min(7, ...hours), to = Math.max(15, ...hours);
  const days = [1, 2, 3, 4, 5, ...[6, 7].filter((d) => cells.some((c) => c.day === d))];
  const max = Math.max(...cells.map((c) => c.n));
  const grid = el('div', 'heat');
  grid.style.setProperty('--cols', to - from + 1);
  grid.setAttribute('role', 'img');
  const busiest = cells.reduce((a, b) => (b.n > a.n ? b : a));
  grid.setAttribute('aria-label', `Am meisten los: ${WEEKDAYS_LONG[busiest.day - 1]} ${busiest.hour} Uhr (${busiest.n})`);
  grid.append(el('span'));
  const wide = to - from < 10;
  for (let hr = from; hr <= to; hr++) grid.append(el('span', 'heat-h', wide || hr % 2 === 0 ? String(hr) : ''));
  for (const d of days) {
    grid.append(el('span', 'heat-d', WEEKDAYS[d - 1]));
    for (let hr = from; hr <= to; hr++) {
      const n = map.get(`${d}|${hr}`) || 0;
      const c = el('span', 'heat-c');
      c.dataset.l = n ? Math.ceil((n / max) * 5) : 0;
      hover(c, () => [`${WEEKDAYS_LONG[d - 1]}, ${hr}–${hr + 1} Uhr`, `${nf.format(n)} Aktionen`]);
      grid.append(c);
    }
  }
  box.replaceChildren(grid);
}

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
let data = null, board = 'week';
function kpis() {
  const t = data.totals || {};
  const daily = data.daily || [];
  const votesDaily = daily.map((d) => d.likes + d.nopes);
  const tiles = [
    ['Bewertungen', nf.format(t.votes || 0), t.today != null ? `heute ${nf.format(t.today)}` : '', votesDaily],
    ['Like-Quote', `${pct(t.likes || 0, t.votes || 0)} %`, `${nf.format(t.likes || 0)} Likes`, daily.filter((d) => d.likes + d.nopes).map((d) => pct(d.likes, d.likes + d.nopes))],
    ['Spiele', nf.format(t.rounds || 0), t.roundsToday != null ? `heute ${nf.format(t.roundsToday)}` : '', daily.map((d) => d.rounds)],
    ['Rekord', t.best != null ? nf.format(t.best) : '–', t.avgScore != null ? `Ø ${nf.format(t.avgScore)} Punkte` : 'Punkte', null],
    ['Spieler', nf.format(t.players || 0), 'mit Spitzname', null],
    ['Aktive Tage', nf.format(t.days || 0), 'mit Bewertungen', null],
  ];
  $('kpis').replaceChildren(...tiles.map(([label, value, sub, spark]) => {
    const k = el('div', 'kpi');
    k.append(el('span', 'kpi-label', label), el('b', 'kpi-value', value), el('span', 'kpi-sub', sub));
    if (spark && spark.some((v) => v > 0)) k.append(sparkline(spark));
    return k;
  }));
}
function renderBoard() {
  for (const b of document.querySelectorAll('[data-board]')) b.setAttribute('aria-pressed', String(b.dataset.board === board));
  const list = data?.leaderboard?.[board] || [];
  const ol = $('stats-board');
  if (!list.length) { ol.replaceChildren(el('li', 'muted chart-empty', 'Noch keine Runden. 🎮 in der App starten!')); return; }
  const me = nick()?.toLowerCase();
  const top = list[0].score || 1;
  ol.replaceChildren(...list.map((r, i) => {
    const li = el('li', `${i < 3 ? `podium p${i + 1}` : ''}${r.name.toLowerCase() === me ? ' is-me' : ''}`.trim() || null);
    const bar = el('span', 'board-bar');
    bar.style.width = `${Math.max(4, (r.score / top) * 100)}%`;
    bar.setAttribute('aria-hidden', 'true');
    const main = el('span', 'board-main');
    main.append(el('span', 'board-name', r.name), bar);
    li.append(el('span', 'board-rank', ['🥇', '🥈', '🥉'][i] || `${i + 1}`), main, el('span', 'board-score', nf.format(r.score)));
    li.setAttribute('aria-label', `Platz ${i + 1}: ${r.name}, ${r.score} Punkte, Stufe ${r.level}`);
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
    split.append(a, b);
    main.append(split);
    li.append(el('span', 'dish-rank', String(i + 1)), main, el('span', 'dish-count', flop ? `✗ ${r.nopes}` : `♥ ${r.likes}`));
    li.setAttribute('aria-label', `${r.dish}, ${r.restaurant}: ${r.likes} Likes, ${r.nopes} Nopes`);
    return li;
  }));
}

function render() {
  if (!data) return;
  hideTip();
  kpis();
  const t = data.totals || {};
  const daily = data.daily || [];
  if (daily.some((d) => d.likes + d.nopes > 0)) {
    columns($('ch-daily'), {
      label: 'Bewertungen pro Tag, Likes und Nopes', stacked: true, every: 7,
      labels: daily.map((d) => shortFmt.format(asDay(d.day))),
      series: [{ values: daily.map((d) => d.likes), cls: 'f-like' }, { values: daily.map((d) => d.nopes), cls: 'hatch' }],
      tipLines: (i) => { const d = daily[i]; return [dayFmt.format(asDay(d.day)), `♥ ${d.likes} Likes`, `✗ ${d.nopes} Nopes`, `${pct(d.likes, d.likes + d.nopes)} % Likes`]; },
    });
  } else empty($('ch-daily'));
  gauge($('ch-gauge'), pct(t.likes || 0, t.votes || 0), `${nf.format(t.likes || 0)} von ${nf.format(t.votes || 0)}`);
  const mini = (label, v) => { const m = el('div', 'mini'); m.append(el('span', null, label), el('b', null, v != null ? `${nf.format(v)} kcal` : '–')); return m; };
  $('rate-split').replaceChildren(mini('Ø gelikt', data.kcal?.liked), mini('Ø abgelehnt', data.kcal?.noped));

  heatmap($('ch-heat'), data.heatmap || []);
  renderBoard();
  dishList($('stats-top'), (data.topDishes || []).slice(0, 6), false);
  dishList($('stats-flop'), (data.flopDishes || []).slice(0, 4), true);
  const rate = (rows, name) => rows.map((c) => ({ label: name(c), share: pct(c.likes, c.total), likes: c.likes, total: c.total }));
  hbars($('stats-cats'), rate(data.categories || [], (c) => c.category));
  hbars($('stats-diets'), rate(data.diets || [], (c) => DIET_NAMES[c.diet] || c.diet));
  // Bistro ohne Stadt; bei „Alle“ mit Standortkürzel davor
  const city = /^(Frankfurt|Düsseldorf|Hannover)\s+/;
  hbars($('stats-rest'), rate(data.restaurants || [], (c) => `${loc ? '' : `${(c.location || '').toUpperCase()} · `}${c.restaurant.replace(city, '')}`));

  const bins = data.kcalBins || [];
  if (bins.length) {
    columns($('ch-kcal'), {
      label: 'Likes und Nopes nach Kalorien',
      labels: bins.map((b) => (b.bin >= 1600 ? '1600+' : String(b.bin))),
      series: [{ values: bins.map((b) => b.likes), cls: 'f-like' }, { values: bins.map((b) => b.nopes), cls: 'hatch' }],
      tipLines: (i) => { const b = bins[i]; return [b.bin >= 1600 ? 'ab 1600 kcal' : `${b.bin}–${b.bin + 199} kcal`, `♥ ${b.likes} Likes`, `✗ ${b.nopes} Nopes`, `${pct(b.likes, b.likes + b.nopes)} % Likes`]; },
    });
  } else empty($('ch-kcal'));
  const scores = data.scores || [];
  if (scores.length) {
    const hi = Math.max(...scores.map((s) => s.bucket));
    const byB = new Map(scores.map((s) => [s.bucket, s.n]));
    const buckets = [];
    for (let b = 0; b <= hi; b += 10) buckets.push(b);
    columns($('ch-scores'), {
      label: 'Verteilung der Punkte', every: Math.ceil(buckets.length / 8),
      labels: buckets.map((b) => (b >= 150 ? '150+' : String(b))),
      series: [{ values: buckets.map((b) => byB.get(b) || 0), cls: 'f-accent' }],
      tipLines: (i) => [buckets[i] >= 150 ? 'ab 150 Punkte' : `${buckets[i]}–${buckets[i] + 9} Punkte`, `${byB.get(buckets[i]) || 0} Runden`],
    });
  } else empty($('ch-scores'), 'Noch keine Runden.');
  if (daily.some((d) => d.rounds > 0)) {
    columns($('ch-rounds'), {
      label: 'Spiele pro Tag', every: 7,
      labels: daily.map((d) => shortFmt.format(asDay(d.day))),
      series: [{ values: daily.map((d) => d.rounds), cls: 'f-accent' }],
      tipLines: (i) => [dayFmt.format(asDay(daily[i].day)), `${daily[i].rounds} Spiele`],
    });
  } else empty($('ch-rounds'), 'Noch keine Runden.');
  const runs = (data.nutrition || []).filter((r) => r.median_kcal != null);
  $('ki-panel').hidden = !runs.length;
  if (runs.length) {
    const thr = runs.at(-1).threshold != null ? Number(runs.at(-1).threshold) : null;
    line($('ch-ki'), {
      label: 'Abweichung KI gegenüber Baukasten je Tag', ref: thr, yFmt: (v) => `${Math.round(v)} %`,
      labels: runs.map((r) => shortFmt.format(asDay(r.day))), values: runs.map((r) => r.median_kcal),
      tipLines: (i) => { const r = runs[i]; return [dayFmt.format(asDay(r.day)), `Abweichung ${r.median_kcal} %`, `${r.replaced} von ${r.dishes} Gerichten mit KI-Werten`, thr != null ? `Schwelle ${thr} %` : '']; },
    });
  }
}

// ---------- Laden, Auffrischen ----------
let loc = '', loading = false, lastLoad = 0;
async function load(quiet = false) {
  if (loading) return;
  loading = true;
  if (!quiet) { $('stats-state').hidden = false; $('stats-state').textContent = 'Lade Statistik …'; }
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
  lastLoad = new Date();
  $('stats-live').textContent = `Live · aktualisiert ${timeFmt.format(lastLoad)}`;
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
  if (msg) $('nick-msg').textContent = msg;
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
    const b = el('button', 'stats-loc', name);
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
  $('stats-refresh').addEventListener('click', () => load(true));

  // Einwilligung, Spitzname, Abschalten
  const form = $('nick-form'), input = $('nick-input'), msg = $('nick-msg'), opt = $('optout');
  form.hidden = false;
  $('optout-row').hidden = false;
  input.value = nick() || '';
  syncConsent();
  $('consent-yes').addEventListener('click', () => { setEnabled(true); syncConsent('Danke! Ab jetzt zählen deine Bewertungen und Spiele anonym mit.'); });
  $('consent-no').addEventListener('click', () => { setEnabled(false); syncConsent('Okay, dieses Gerät sendet nichts.'); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    if (raw && !cleanNick(raw)) { msg.textContent = '2 bis 16 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt, Strich.'; return; }
    const saved = setNick(raw);
    input.value = saved || '';
    msg.textContent = saved ? `Gespeichert. Ab der nächsten Runde stehst du als „${saved}“ in der Liste.` : 'Gelöscht. Deine Runden zählen als „Anonym“.';
    if (data) renderBoard();
  });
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
