// Easter Egg „Tablett-Rush“: Essen fangen, Angebranntes und Verdorbenes meiden. Wird erst beim Aufruf nachgeladen (import()).
// Die Spiellogik (newState, step, addScore, rank) ist frei von DOM und wird in test/game.test.js geprüft.
// Farben kommen aus den CSS-Variablen der Seite (Farbthema, Hell/Dunkel); fest sind nur Gold (Kuchen) und Schatten.

export const GOOD = ['🥗', '🍎', '🥕', '🍕', '🍔', '🌮', '🍝', '🍜', '🥐', '🍌', '🥦', '🍟'];
export const BONUS = ['🍰', '🍩']; // selten, 3 Punkte
export const BAD = ['🔥', '🦠', '🪰', '🪳']; // Angebranntes und Verdorbenes (Keime, Fliegen, Kakerlaken): fangen kostet ein Leben
export const HEART = '❤️'; // selten: ein Leben zurück
export const COFFEE = '☕'; // selten: Koffein-Kick, sechs Sekunden schneller (×1,3), dafür +1 Punkt je Treffer
export const HEARTY = ['🍕', '🍔', '🍟', '🌮', '🍝']; // deftig: „schwer im Magen“, drei Sekunden langsamer (×0,8)
export const BOOST = 1.3, HEAVY = 0.8;
// Tempo des Spiels aus den laufenden Effekten (Kaffee und Deftiges heben sich teilweise auf)
export function tempo(s) { return (s.coffee > 0 ? BOOST : 1) * (s.heavy > 0 ? HEAVY : 1); }
export const LIVES = 3;
export const BEST_KEY = 'swipe-game-best'; // Rekord (Zahl), unverändert seit der ersten Version
export const TOP_KEY = 'swipe-game-top'; // Bestenliste (JSON-Array, höchstens 5 Zahlen)
export const LEVELS = ['Frühstück', 'Mittagsansturm', 'Stoßzeit', 'Kantinenchaos', 'Küchenfeuer', 'Michelin-Wahnsinn'];
export const RANKS = [[0, 'Küchen-Neuling'], [10, 'Tablett-Träger'], [25, 'Kantinenprofi'], [50, 'Sternekoch'], [80, 'Mittagslegende']];

export function level(score) { return Math.floor(score / 8); }
export function levelName(lv) { return LEVELS[Math.min(lv, LEVELS.length - 1)]; }
export function mult(combo) { return Math.min(4, 1 + Math.floor(combo / 5)); } // ×2 ab 5, ×3 ab 10, ×4 ab 15 Fängen in Folge
export function rank(score) { let r = RANKS[0][1]; for (const [min, name] of RANKS) if (score >= min) r = name; return r; }

// Bestenliste defensiv lesen und fortschreiben: nur endliche Zahlen > 0, absteigend, höchstens 5.
export function cleanTop(list) {
  return (Array.isArray(list) ? list : []).filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.floor(n)).sort((a, b) => b - a).slice(0, 5);
}
export function addScore(list, score) {
  const top = cleanTop(list);
  const isRecord = score > 0 && score > (top[0] ?? 0);
  return { top: cleanTop([...top, score]), isRecord };
}

export function newState(w, h, { lives = LIVES } = {}) {
  const trayW = Math.max(84, Math.min(130, w * 0.28));
  return {
    w, h, trayW, trayH: 26, x: w / 2, items: [], log: [], score: 0, lives, maxLives: lives, spawn: 0.4, over: false,
    caught: 0, combo: 0, maxCombo: 0, coffee: 0, heavy: 0, lv: 0,
  };
}

// Ein Zeitschritt (dt in Sekunden). rng liefert Zahlen in [0, 1). Gibt Ereignisse zurück:
// 'good', 'bonus', 'bad', 'miss', 'heart', 'coffee', 'heavy', 'level', 'over'. Zusätzlich landen sie mit Ort und Text in s.log (für Effekte).
export function step(s, dt, rng = Math.random) {
  const ev = [];
  const note = (name, x, y, text) => { ev.push(name); s.log.push({ ev: name, x, y, text }); };
  if (s.over) return ev;
  dt = Math.min(dt, 0.05); // nach Tab-Wechsel nicht springen
  s.coffee = Math.max(0, s.coffee - dt); s.heavy = Math.max(0, s.heavy - dt); // Effekte laufen in echter Zeit ab
  dt *= tempo(s);
  const lv = level(s.score);
  s.spawn -= dt;
  if (s.spawn <= 0) {
    s.spawn = Math.max(0.42, 0.95 - lv * 0.07) * (0.8 + rng() * 0.4);
    const r = rng();
    const badP = Math.min(0.32, 0.14 + lv * 0.02);
    const heartP = s.lives < s.maxLives ? 0.025 : 0;
    let kind = 'good';
    if (r < badP) kind = 'bad';
    else if (r < badP + heartP) kind = 'heart';
    else if (r < badP + heartP + 0.03) kind = 'coffee';
    else if (r < badP + heartP + 0.03 + 0.07) kind = 'bonus';
    const list = { bad: BAD, bonus: BONUS, heart: [HEART], coffee: [COFFEE], good: GOOD }[kind];
    const size = 38 + rng() * 10;
    s.items.push({
      kind, emoji: list[Math.floor(rng() * list.length)], size,
      x: size / 2 + rng() * (s.w - size), y: -size,
      vy: s.h * (0.3 + lv * 0.03 + rng() * 0.08), rot: (rng() - 0.5) * 1.2, vr: (rng() - 0.5) * 2,
    });
  }
  const trayTop = s.h - 64 - s.trayH; // über der Fingerzone am unteren Rand
  const keep = [];
  for (const it of s.items) {
    it.y += it.vy * dt;
    it.rot += it.vr * dt;
    const bottom = it.y + it.size / 2;
    const over = Math.abs(it.x - s.x) < s.trayW / 2 + it.size * 0.25;
    if (bottom >= trayTop && it.y <= trayTop + s.trayH && over) {
      if (it.kind === 'bad') { s.lives--; s.combo = 0; note('bad', it.x, trayTop, 'Autsch!'); }
      else if (it.kind === 'heart') { s.lives = Math.min(s.maxLives, s.lives + 1); note('heart', it.x, trayTop, '+❤️'); }
      else if (it.kind === 'coffee') { s.coffee = 6; note('coffee', it.x, trayTop, 'Koffein-Kick!'); }
      else {
        const p = (it.kind === 'bonus' ? 3 : 1) * mult(s.combo) + (s.coffee > 0 ? 1 : 0);
        s.score += p; s.caught++; s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo);
        note(it.kind === 'bonus' ? 'bonus' : 'good', it.x, trayTop, `+${p}`);
        if (HEARTY.includes(it.emoji)) { if (s.heavy <= 0) note('heavy', it.x, trayTop - 26, 'Schwer im Magen'); s.heavy = 3; }
      }
      continue;
    }
    if (it.y - it.size / 2 > s.h) {
      if (it.kind === 'good' || it.kind === 'bonus') { s.lives--; s.combo = 0; note('miss', it.x, s.h - 40, 'Verpasst'); }
      continue;
    }
    keep.push(it);
  }
  s.items = keep;
  if (level(s.score) > s.lv) { s.lv = level(s.score); note('level', s.w / 2, s.h * 0.35, `Stufe ${s.lv + 1}: ${levelName(s.lv)}`); }
  if (s.lives <= 0) { s.lives = 0; s.over = true; note('over', s.w / 2, s.h / 2, 'Feierabend'); }
  return ev;
}

// Nächster Rang (für „noch N Punkte bis …“), null ab dem höchsten
export function nextRank(score) { const n = RANKS.find(([min]) => min > score); return n ? { min: n[0], name: n[1], left: n[0] - score } : null; }
// Fortschritt innerhalb der Stufe (0…1), für den Balken in der Leiste
export function levelProgress(score) { return (score % 8) / 8; }

// ---------- Oberfläche ----------
// Aufbau: .game (Vollbild) > .game-stage (Spielfläche, am Handy randlos, am Desktop als hochkantes Panel) mit Canvas, Leiste (HUD) und Fenstern darüber.
// opts: onClose, onScore(s, sekunden) -> Promise<{ week, all } | null> (Bestenliste, optional), lives/rng (nur für Tests), countdown (Standard an).
export function startGame({ onClose, onScore, lives = LIVES, rng = Math.random, countdown = true } = {}) {
  const root = document.createElement('div');
  root.className = 'game';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Tablett-Rush, Minispiel');
  const coarse = !!matchMedia?.('(pointer: coarse)').matches;
  root.innerHTML = `
    <div class="game-stage">
      <canvas class="game-canvas" aria-hidden="true"></canvas>
      <div class="game-hud">
        <div class="game-row">
          <span class="game-chip game-lives" role="img"></span>
          <div class="game-scorebox"><span class="game-score">0</span><span class="game-score-label">Punkte</span></div>
          <div class="game-btns">
            <button type="button" class="game-icon game-pause" aria-label="Pause" title="Pause (P)"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="3.6" height="14" rx="1.3"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.3"/></svg></button>
            <button type="button" class="game-icon game-close" aria-label="Spiel schließen" title="Schließen (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button>
          </div>
        </div>
        <div class="game-row game-row2">
          <span class="game-chip game-level"></span>
          <span class="game-chip game-combo"></span>
          <span class="game-chip game-best"></span>
        </div>
      </div>
      <div class="game-rotate" role="status"><span class="game-rotate-icon" aria-hidden="true">📱</span>Tablett-Rush läuft nur hochkant.<br>Bitte das Handy drehen.</div>
      <div class="game-panel">
        <div class="game-panel-box">
          <div class="game-hero" aria-hidden="true"><span class="game-hero-tray">🍽️</span><span class="game-hero-f f1">🍕</span><span class="game-hero-f f2">🥗</span><span class="game-hero-f f3">🍩</span></div>
          <p class="game-kicker"></p>
          <h2 class="game-title"></h2>
          <div class="game-bigscore" hidden></div>
          <p class="game-text"></p>
          <div class="game-progress" hidden><div class="game-progress-bar"><i></i></div><span></span></div>
          <ul class="game-legend" hidden></ul>
          <div class="game-stats" hidden></div>
          <ol class="game-top" hidden></ol>
          <p class="game-rank" hidden></p>
          <div class="game-actions">
            <button type="button" class="pill-btn game-go">Los</button>
            <button type="button" class="pill-btn secondary game-exit">Schließen</button>
          </div>
          <p class="game-keys"></p>
        </div>
      </div>
    </div>`;
  const q = (c) => root.querySelector(c);
  const stage = q('.game-stage'), canvas = q('.game-canvas'), ctx = canvas.getContext('2d');
  const scoreEl = q('.game-score'), livesEl = q('.game-lives'), panel = q('.game-panel'), text = q('.game-text'), go = q('.game-go');
  const titleEl = q('.game-title'), kickerEl = q('.game-kicker'), heroEl = q('.game-hero'), bigEl = q('.game-bigscore'), progEl = q('.game-progress');
  const legendEl = q('.game-legend'), statsEl = q('.game-stats'), topEl = q('.game-top'), rankEl = q('.game-rank'), keysEl = q('.game-keys');
  const levelEl = q('.game-level'), comboEl = q('.game-combo'), bestEl = q('.game-best'), pauseBtn = q('.game-pause');
  const prevFocus = document.activeElement;
  const still = !!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.dataset.still = still ? '1' : '0';
  document.body.append(root);
  document.body.classList.add('game-open');

  // Farben aus dem aktuellen Farbthema (Hell/Dunkel eingeschlossen). Nur Gold (Kuchen, Rekord) und Schatten sind fest.
  const cs = getComputedStyle(root);
  const col = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  const C = {
    accent: col('--accent', '#2761d6'), accentText: col('--accent-text', '#2761d6'), like: col('--like-text', '#157f43'), likeFill: col('--like', '#157f43'),
    nope: col('--nope', '#e5484d'), text: col('--text', '#1b1d22'), bg: col('--bg', '#ffffff'), surface: col('--surface', '#ffffff'),
    border: col('--border', '#e3e5ea'), muted: col('--muted', '#5f6575'), gold: '#f5b301',
  };
  const dark = document.documentElement.dataset.theme === 'dark';

  let s = null, raf = 0, last = 0, running = false, dpr = 1, left = false, right = false, state = 'start';
  let tx = 0, tilt = 0, clock = 0, shake = 0, flash = 0, bump = 0, count = 0, goFlash = 0, lastLives = lives, lastScore = 0;
  let parts = [], pops = [], rings = [], banner = null, top = [], best = 0, startedOnce = false, played = 0; // played: Spielzeit in Sekunden ohne Countdown und Pause
  try { top = cleanTop(JSON.parse(localStorage.getItem(TOP_KEY))); } catch {}
  try { best = Math.max(Number(localStorage.getItem(BEST_KEY)) || 0, top[0] || 0); } catch { best = top[0] || 0; }
  const sideways = () => !!matchMedia?.('(orientation: landscape) and (pointer: coarse)').matches;

  // Emojis einmal vorrendern (mit weichem Schatten): fillText mit wechselnder Schrift pro Frame ist auf Handys langsam.
  const sprites = new Map();
  function sprite(emoji, size, shadow = true) {
    const px = Math.round(size);
    const key = `${emoji}|${px}|${dpr}|${shadow}`;
    let c = sprites.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = Math.ceil(px * 1.6 * dpr);
      const g = c.getContext('2d');
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${px * dpr}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      if (shadow) { g.shadowColor = dark ? 'rgba(0,0,0,.55)' : 'rgba(20,24,40,.28)'; g.shadowBlur = 6 * dpr; g.shadowOffsetY = 3 * dpr; }
      g.fillText(emoji, c.width / 2, c.height / 2);
      sprites.set(key, c);
    }
    return c;
  }
  function blit(emoji, size, x, y, rot = 0, sx = 1, sy = 1, alpha = 1, shadow = true) {
    const c = sprite(emoji, size, shadow);
    const w = c.width / dpr, h = c.height / dpr;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.drawImage(c, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  }
  function label(t, x, y, size, color, alpha = 1, weight = 900) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, size / 4.5); ctx.strokeStyle = C.surface; ctx.strokeText(t, x, y);
    ctx.fillStyle = color; ctx.fillText(t, x, y);
    ctx.restore();
  }

  // Hintergrund: Lichtschein in der Stufenfarbe, ruhige Fliesenwand und unten die Theke, auf der das Tablett gleitet.
  const FLOOR = 64; // Fingerzone unten, entspricht der Logik in step()
  function drawBg() {
    const { w, h } = s;
    // Stufenfarbe: wechselt sanft mit jeder Stufe
    const tints = [C.accent, C.like, C.gold, C.nope];
    const g = ctx.createRadialGradient(w / 2, -h * 0.1, 0, w / 2, -h * 0.1, h * 0.9);
    g.addColorStop(0, tints[s.lv % tints.length]); g.addColorStop(1, 'transparent');
    ctx.globalAlpha = dark ? 0.22 : 0.14; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Fliesen
    ctx.globalAlpha = dark ? 0.035 : 0.05; ctx.strokeStyle = C.text; ctx.lineWidth = 1;
    const tw = 44, th = 22, wallEnd = h - FLOOR - 40;
    ctx.beginPath();
    for (let y = th, r = 0; y < wallEnd; y += th, r++) {
      ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5);
      for (let x = (r % 2 ? tw / 2 : 0); x < w; x += tw) { ctx.moveTo(x + 0.5, y); ctx.lineTo(x + 0.5, Math.min(y + th, wallEnd)); }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Theke
    const ty = h - FLOOR + 2;
    const cg = ctx.createLinearGradient(0, ty, 0, h);
    cg.addColorStop(0, C.surface); cg.addColorStop(1, C.bg);
    ctx.fillStyle = cg; ctx.fillRect(0, ty, w, h - ty);
    ctx.fillStyle = C.border; ctx.fillRect(0, ty, w, 2);
    const sh = ctx.createLinearGradient(0, ty - 18, 0, ty);
    sh.addColorStop(0, 'transparent'); sh.addColorStop(1, dark ? 'rgba(0,0,0,.35)' : 'rgba(20,24,40,.08)');
    ctx.fillStyle = sh; ctx.fillRect(0, ty - 18, w, 18);
    // Führungsschiene mit Pfeilen, solange noch nichts gefangen wurde
    if (s.caught === 0 && !s.over && !(s.coffee > 0 || s.heavy > 0)) {
      ctx.globalAlpha = 0.5 + (still ? 0 : Math.sin(clock * 3) * 0.2);
      label(coarse ? '‹  ziehen  ›' : '‹  ← →  ›', w / 2, ty + FLOOR / 2 - 2, 13, C.muted, ctx.globalAlpha, 700);
      ctx.globalAlpha = 1;
    }
  }
  // Tablett als Vektorzeichnung: Schatten auf der Theke, Tablett in Akzentfarbe mit Griffen, Teller darauf. Kippt in Fahrtrichtung, federt beim Fangen.
  function drawTray() {
    const { h } = s;
    const w = s.trayW, x = s.x, y = h - FLOOR - 13; // Mitte des Tabletts
    const squash = 1 + bump * 0.16;
    ctx.save();
    // Schatten
    ctx.globalAlpha = dark ? 0.5 : 0.22; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(x, h - FLOOR + 8, w * 0.46, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(x, y + 6); ctx.rotate(tilt); ctx.scale(1 / squash, squash); ctx.translate(0, -6);
    // Tablett mit Rand, Mulde und Griffschlitzen
    ctx.fillStyle = C.accent; rrect(-w / 2, -10, w, 20, 8); ctx.fill();
    ctx.globalAlpha = 0.3; ctx.fillStyle = '#fff'; rrect(-w / 2 + 3, -10, w - 6, 3, 2); ctx.fill(); // Glanzkante
    ctx.globalAlpha = 0.2; ctx.fillStyle = '#000'; rrect(-w / 2 + 14, -6, w - 28, 11, 5); ctx.fill(); // Mulde
    ctx.globalAlpha = 0.35; rrect(-w / 2 + 4, -3, 6, 6, 3); ctx.fill(); rrect(w / 2 - 10, -3, 6, 6, 3); ctx.fill(); // Griffe
    ctx.globalAlpha = 1;
    // Teller und Becher (Porzellan, in jedem Farbthema hell)
    const china = '#fbfbfd', edge = 'rgba(20,24,40,.16)';
    ctx.fillStyle = china; ctx.strokeStyle = edge; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(-w * 0.1, -4, w * 0.22, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-w * 0.1, -4, w * 0.13, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
    rrect(w * 0.2, -17, 12, 15, 3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(w * 0.2 + 13, -10, 4, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.restore();
  }
  // Ringe hinter Gegenständen: Gefahr pulsiert rot, Kuchen funkelt golden, Herz/Kaffee in Akzentfarbe. So erkennt man beim schnellen Hinsehen, was was ist.
  function drawItem(it) {
    const ring = it.kind === 'bad' ? C.nope : it.kind === 'bonus' ? C.gold : it.kind === 'heart' || it.kind === 'coffee' ? C.accentText : null;
    if (ring) {
      const pulse = still ? 1 : 1 + Math.sin(clock * 8 + it.x) * 0.08;
      const r = it.size * 0.62 * pulse;
      const g = ctx.createRadialGradient(it.x, it.y, r * 0.3, it.x, it.y, r);
      g.addColorStop(0, 'transparent'); g.addColorStop(1, ring);
      ctx.globalAlpha = it.kind === 'bad' ? 0.42 : 0.32; ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = it.kind === 'bad' ? 0.8 : 0.6; ctx.strokeStyle = ring; ctx.lineWidth = 2;
      if (it.kind === 'bad') ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(it.x, it.y, r, still ? 0 : clock * 2, (still ? 0 : clock * 2) + Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    blit(it.emoji, it.size, it.x, it.y, it.rot);
  }
  function drawPops() {
    for (const p of pops) {
      const age = p.max - p.life;
      const sc = still ? 1 : Math.min(1, 0.6 + age * 4) + Math.max(0, 0.25 - age) * 1.2; // springt kurz auf
      ctx.font = `900 ${p.big ? 20 : 17}px system-ui, sans-serif`;
      const half = ctx.measureText(p.text).width / 2 + 10;
      const x = Math.min(Math.max(p.x, half), s.w - half);
      label(p.text, x, p.y, (p.big ? 20 : 17) * sc, p.color, Math.min(1, p.life * 2));
    }
  }
  function drawFx() {
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.8;
      ctx.strokeStyle = r.color; ctx.lineWidth = 3 * (r.life / r.max) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      if (p.e) blit(p.e, 14, p.x, p.y, p.r, 1, 1, ctx.globalAlpha, false);
      else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    // Treffer: roter Rand statt Vollfläche
    if (flash > 0) {
      const { w, h } = s;
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, 'transparent'); g.addColorStop(1, C.nope);
      ctx.globalAlpha = Math.min(0.55, flash * 0.7); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1;
    }
  }
  // Effekte als kleine Plakette mit ablaufendem Balken, unten in der Theke (dort fällt nichts mehr, was man fangen muss)
  function drawEffects() {
    const fx = [];
    if (s.coffee > 0) fx.push(['☕', `Koffein ×${String(BOOST).replace('.', ',')}`, s.coffee / 6, C.accentText]);
    if (s.heavy > 0) fx.push(['😴', 'Schwer im Magen', s.heavy / 3, C.muted]);
    if (!fx.length) return;
    const hudBottom = s.h - FLOOR + 16;
    const bw = Math.min(160, (s.w - 32 - (fx.length - 1) * 8) / fx.length), bh = 30;
    let x = s.w / 2 - (fx.length * bw + (fx.length - 1) * 8) / 2;
    for (const [icon, t, frac, color] of fx) {
      ctx.save();
      ctx.globalAlpha = 0.94; ctx.fillStyle = C.surface; rrect(x, hudBottom, bw, bh, 12); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 1.5; rrect(x, hudBottom, bw, bh, 12); ctx.stroke();
      ctx.fillStyle = color; ctx.globalAlpha = 0.9; rrect(x + 8, hudBottom + bh - 5, (bw - 16) * Math.max(0, Math.min(1, frac)), 3, 2); ctx.fill();
      ctx.globalAlpha = 1;
      blit(icon, 14, x + 17, hudBottom + 13, 0, 1, 1, 1, false);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '800 12px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = C.text; ctx.fillText(t, x + 30, hudBottom + 13, bw - 36);
      ctx.restore();
      x += bw + 8;
    }
    // Koffein: Tempostreifen an den Rändern
    if (s.coffee > 0 && !still) {
      ctx.globalAlpha = 0.18; ctx.strokeStyle = C.accentText; ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const lx = (i % 2 ? s.w - 10 - (i * 7) % 24 : 10 + (i * 7) % 24), ly = ((clock * 900 + i * 137) % (s.h + 120)) - 60;
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + 50); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  // Stufenwechsel: schmale Plakette direkt unter der Leiste, nur kurz sichtbar und leicht durchscheinend
  const BANNER = 1.4;
  function drawBanner() {
    if (!banner || banner.life <= 0) return;
    const a = Math.min(1, banner.life * 3, (BANNER - banner.life) * 6) * 0.88;
    ctx.save();
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    const bw = Math.min(s.w - 24, ctx.measureText(banner.text).width + 28), bh = 28;
    const x = s.w / 2 - bw / 2, y = hudH() + 6;
    ctx.globalAlpha = a; ctx.fillStyle = C.surface; rrect(x, y, bw, bh, 14); ctx.fill();
    ctx.strokeStyle = C.accentText; ctx.lineWidth = 1.5; rrect(x, y, bw, bh, 14); ctx.stroke();
    ctx.fillStyle = C.accentText; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(banner.text, s.w / 2, y + bh / 2 + 0.5, bw - 16);
    ctx.restore();
  }
  let hudCache = 0;
  function hudH() { return hudCache || (hudCache = q('.game-hud').getBoundingClientRect().height); }
  function draw() {
    const { w, h } = s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (shake > 0 && !still) ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
    drawBg();
    drawBanner(); // Hinweise liegen hinter dem Essen, damit man immer sieht, was fällt
    drawPops();
    for (const it of s.items) drawItem(it);
    drawTray();
    drawFx();
    ctx.restore();
    if (count > 0 || goFlash > 0) { // Countdown 3 · 2 · 1 · Los!
      const n = count > 0 ? String(Math.ceil(count)) : 'Los!';
      const f = count > 0 ? count % 1 || 1 : goFlash;
      const sc = still ? 1 : 0.8 + f * 0.5;
      const cy = h * 0.42;
      ctx.globalAlpha = 0.9; ctx.fillStyle = C.surface;
      ctx.beginPath(); ctx.arc(w / 2, cy, 70, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
      if (count > 0) { // Ring läuft pro Sekunde einmal herum
        ctx.strokeStyle = C.accentText; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(w / 2, cy, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke(); ctx.lineCap = 'butt';
      }
      label(n, w / 2, cy + 2, (count > 0 ? 72 : 44) * sc, C.accentText, Math.min(1, f * 2.5));
    }
    drawEffects();
  }

  function hud() {
    const n = s ? s.lives : lives, max = s ? s.maxLives : lives;
    const sc = s ? s.score : 0;
    scoreEl.textContent = String(sc);
    scoreEl.setAttribute('aria-label', `${sc} Punkte`);
    if (sc > lastScore && !still) { scoreEl.classList.remove('pop'); void scoreEl.offsetWidth; scoreEl.classList.add('pop'); }
    lastScore = sc;
    livesEl.replaceChildren(...Array.from({ length: max }, (_, i) => {
      const h = document.createElement('span');
      h.className = 'game-heart' + (i >= n ? ' lost' : '') + (i === n && n < lastLives && !still ? ' hit' : '');
      h.textContent = i < n ? '❤️' : '🖤';
      return h;
    }));
    livesEl.setAttribute('aria-label', `${n} von ${max} Leben`);
    lastLives = n;
    const lv = s ? s.lv : 0;
    const nm = document.createElement('span');
    nm.className = 'game-lvname';
    nm.textContent = ` · ${levelName(lv)}`;
    const bar = document.createElement('i');
    bar.className = 'game-lvbar';
    bar.style.setProperty('--p', String(levelProgress(sc)));
    levelEl.replaceChildren(`Stufe ${lv + 1}`, nm, bar); // auf ganz schmalen Handys entfällt der Name per CSS
    const m = s ? mult(s.combo) : 1;
    comboEl.textContent = s && s.combo >= 2 ? `Combo ${s.combo} · ×${m}` : 'Combo ×1';
    comboEl.classList.toggle('hot', m > 1);
    comboEl.dataset.m = String(m);
    bestEl.textContent = `🏆 ${Math.max(best, sc)}`;
  }
  function resize() {
    const r = canvas.getBoundingClientRect();
    hudCache = 0;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (s && ratio === dpr && Math.abs(r.width - s.w) < 1 && Math.abs(r.height - s.h) < 1) return; // nichts geändert: kein Neuaufbau, kein Ruck
    dpr = ratio;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    sprites.clear();
    if (s) { s.w = r.width; s.h = r.height; s.trayW = newState(r.width, r.height).trayW; s.x = Math.min(Math.max(s.x, s.trayW / 2), s.w - s.trayW / 2); tx = s.x; if (!running) draw(); }
  }

  function burst(x, y, colors, n, power = 1) {
    if (still) return;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
      const v = (120 + Math.random() * 200) * power;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0, life: 0.5 + Math.random() * 0.35, size: 2 + Math.random() * 3, color: colors[i % colors.length] });
    }
  }
  function effects(log) {
    for (const l of log) {
      if (l.ev === 'good' || l.ev === 'bonus') {
        bump = 1;
        const bonus = l.ev === 'bonus';
        pops.push({ x: l.x, y: l.y - 26, text: l.text, color: bonus ? C.accentText : C.like, life: 0.9, max: 0.9, big: bonus });
        rings.push({ x: l.x, y: l.y, r: 12, vr: 140, color: bonus ? C.gold : C.like, life: 0.4, max: 0.4 });
        burst(l.x, l.y, bonus ? [C.gold, C.accent, C.like] : [C.like, C.accent], bonus ? 16 : 9);
        if (bonus && !still) for (let i = 0; i < 4; i++) parts.push({ e: '✨', x: l.x, y: l.y, vx: (Math.random() - 0.5) * 240, vy: -120 - Math.random() * 160, r: 0, life: 0.7 });
        const m = mult(s.combo), mPrev = mult(s.combo - 1);
        if (m > mPrev) { pops.push({ x: s.x, y: s.h - FLOOR - 70, text: `Combo ×${m}!`, color: C.accentText, life: 0.9, max: 0.9, big: true }); navigator.vibrate?.(15); }
      } else if (l.ev === 'bad' || l.ev === 'miss') {
        pops.push({ x: l.x, y: l.y - 26, text: l.text, color: C.nope, life: 0.9, max: 0.9 });
        if (l.ev === 'bad') { flash = 1; shake = 1; burst(l.x, l.y, [C.nope, C.muted], 12); navigator.vibrate?.(40); }
        else { flash = 0.5; }
      } else if (l.ev === 'heavy') {
        // steht als Plakette oben, kein zusätzlicher Text
      } else if (l.ev === 'heart' || l.ev === 'coffee') {
        pops.push({ x: l.x, y: l.y - 26, text: l.text, color: C.accentText, life: 1.1, max: 1.1, big: true });
        rings.push({ x: l.x, y: l.y, r: 12, vr: 180, color: C.accentText, life: 0.5, max: 0.5 }); burst(l.x, l.y, [C.accent, C.accentText], 10);
      } else if (l.ev === 'level') {
        banner = { text: `⬆ ${l.text}`, life: BANNER };
      } else if (l.ev === 'over') {
        shake = 1; navigator.vibrate?.(120);
      }
    }
  }
  function tickFx(dt) {
    clock += dt;
    shake = Math.max(0, shake - dt * 3);
    flash = Math.max(0, flash - dt * 2.2);
    bump = Math.max(0, bump - dt * 6);
    goFlash = Math.max(0, goFlash - dt * 1.6);
    if (banner) banner.life -= dt;
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt; p.life -= dt; if (p.e) p.r += dt * 4; }
    for (const p of pops) { p.y -= 36 * dt; p.life -= dt; }
    for (const r of rings) { r.r += r.vr * dt; r.life -= dt; }
    parts = parts.filter((p) => p.life > 0);
    pops = pops.filter((p) => p.life > 0);
    rings = rings.filter((r) => r.life > 0);
  }

  function frame(t) {
    if (!running) return;
    if (sideways()) { last = 0; draw(); raf = requestAnimationFrame(frame); return; } // Querformat am Handy: Pause, bis es wieder hochkant ist
    const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
    last = t;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir) tx = Math.min(Math.max(tx + dir * s.w * 0.9 * dt, s.trayW / 2), s.w - s.trayW / 2);
    const px = s.x;
    s.x += (tx - s.x) * Math.min(1, dt * 22); // Tablett folgt weich, nicht ruckartig
    if (dt) tilt += ((Math.max(-0.3, Math.min(0.3, (s.x - px) / dt * 0.0005))) - tilt) * Math.min(1, dt * 12);
    tickFx(dt);
    if (count > 0) { count -= dt; if (count <= 0) { count = 0; goFlash = 1; s.spawn = 0.2; } }
    else {
      played += dt;
      const ev = step(s, dt, rng);
      if (ev.length) { effects(s.log); s.log = []; hud(); }
    }
    draw();
    if (s.over) return finish();
    raf = requestAnimationFrame(frame);
  }

  // Fenster (Start, Pause, Ende) aus Bausteinen
  function showPanel(mode, { kicker = '', title, body = '', big = null, legend = false, stats, topList, progress = null, keys = '' }) {
    state = mode;
    panel.dataset.mode = mode;
    heroEl.hidden = mode !== 'start';
    kickerEl.textContent = kicker; kickerEl.hidden = !kicker;
    titleEl.textContent = title;
    text.textContent = body; text.hidden = !body;
    bigEl.hidden = big == null;
    if (big != null) countUp(bigEl, big);
    legendEl.hidden = !legend;
    if (legend && !legendEl.childElementCount) {
      const rows = [
        ['🥗🍎🍕', 'Fangen', '+1 Punkt', 'good'], ['🍰🍩', 'Kuchen', '+3 Punkte', 'bonus'],
        ['🔥🦠🪰', 'Meiden', 'kostet ein Leben', 'bad'], ['☕', 'Koffein', 'schneller, +1 je Treffer', 'power'],
        ['🍔🍟', 'Deftig', 'bremst kurz', 'slow'], ['❤️', 'Herz', 'ein Leben zurück', 'power'],
      ];
      for (const [e, t, d, k] of rows) {
        const li = document.createElement('li'); li.className = k;
        const i = document.createElement('span'); i.className = 'game-legend-e'; i.textContent = e; i.setAttribute('aria-hidden', 'true');
        const b = document.createElement('b'); b.textContent = t;
        const sm = document.createElement('span'); sm.textContent = d;
        const tx2 = document.createElement('span'); tx2.className = 'game-legend-t'; tx2.append(b, sm);
        li.append(i, tx2); legendEl.append(li);
      }
    }
    statsEl.hidden = !stats;
    statsEl.replaceChildren();
    for (const [k, v] of stats || []) {
      const d = document.createElement('div');
      const b = document.createElement('b'); b.textContent = v;
      const sm = document.createElement('span'); sm.textContent = k;
      d.append(b, sm); statsEl.append(d);
    }
    progEl.hidden = !progress;
    if (progress) { progEl.querySelector('i').style.setProperty('--p', String(progress.frac)); progEl.querySelector('span').textContent = progress.text; }
    topEl.hidden = !topList || !topList.length;
    topEl.replaceChildren();
    const medals = ['🥇', '🥈', '🥉'];
    for (const [n, hi] of topList || []) {
      const li = document.createElement('li');
      const m = document.createElement('span'); m.className = 'game-top-m'; m.textContent = medals[topEl.childElementCount] || `${topEl.childElementCount + 1}.`; m.setAttribute('aria-hidden', 'true');
      const v = document.createElement('span'); v.textContent = `${n} Punkte`;
      li.append(m, v);
      if (hi) { li.className = 'new'; const t = document.createElement('span'); t.className = 'game-top-tag'; t.textContent = 'Neu'; li.append(t); }
      topEl.append(li);
    }
    keysEl.textContent = keys; keysEl.hidden = !keys;
    rankEl.hidden = true;
    panel.hidden = false;
    panel.scrollTop = 0; q('.game-panel-box').scrollTop = 0;
    pauseBtn.disabled = true;
  }
  let countRaf = 0;
  function countUp(el, n) {
    cancelAnimationFrame(countRaf);
    if (still || n <= 0) { el.textContent = String(n); return; }
    const t0 = performance.now(), dur = Math.min(900, 300 + n * 15);
    const tick = (t) => { const f = Math.min(1, (t - t0) / dur); el.textContent = String(Math.round(n * (1 - (1 - f) ** 3))); if (f < 1) countRaf = requestAnimationFrame(tick); };
    el.textContent = '0';
    countRaf = requestAnimationFrame(tick);
  }
  function finish() {
    running = false;
    cancelAnimationFrame(raf);
    const res = addScore(top, s.score);
    top = res.top;
    best = Math.max(best, s.score);
    try { localStorage.setItem(TOP_KEY, JSON.stringify(top)); localStorage.setItem(BEST_KEY, String(best)); } catch {}
    hud();
    const hi = res.isRecord;
    const idx = top.indexOf(s.score);
    const nx = nextRank(s.score);
    const cur = RANKS.filter(([min]) => min <= s.score).pop()[0];
    showPanel('over', {
      kicker: hi ? '🏆 Neuer Rekord' : '',
      title: 'Feierabend',
      big: s.score,
      body: rank(s.score),
      progress: nx ? { frac: (s.score - cur) / (nx.min - cur), text: `Noch ${nx.left} ${nx.left === 1 ? 'Punkt' : 'Punkte'} bis „${nx.name}“` } : { frac: 1, text: 'Höchster Rang erreicht' },
      stats: [['Gefangen', String(s.caught)], ['Beste Combo', String(s.maxCombo)], ['Stufe', String(s.lv + 1)]],
      topList: top.map((n, i) => [n, i === idx && s.score > 0]),
    });
    panel.classList.toggle('record', hi);
    go.textContent = 'Nochmal';
    go.focus();
    const round = s;
    Promise.resolve(onScore?.(s, played)).then((r) => {
      if (!r || s !== round || state !== 'over' || !Number.isFinite(r.week)) return; // inzwischen neue Runde
      const a = document.createElement('a');
      a.href = 'stats.html';
      a.textContent = 'Bestenliste';
      rankEl.replaceChildren(`Platz ${r.week} diese Woche · `, a);
      rankEl.hidden = false;
    }, () => {});
  }
  function begin() {
    resize();
    const r = canvas.getBoundingClientRect();
    s = newState(r.width, r.height, { lives });
    tx = s.x; tilt = 0; parts = []; pops = []; rings = []; banner = null; flash = shake = bump = goFlash = 0; played = 0; lastLives = lives; lastScore = 0;
    count = countdown ? 3 : 0;
    if (!countdown) s.spawn = 0.4;
    hud();
    panel.hidden = true;
    panel.classList.remove('record');
    pauseBtn.disabled = false;
    running = true; startedOnce = true; state = 'play';
    last = 0;
    root.dataset.state = 'running';
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    if (!running) return;
    running = false; cancelAnimationFrame(raf);
    showPanel('pause', { title: 'Pause', body: `${s.score} Punkte · Stufe ${s.lv + 1} · ${levelName(s.lv)}`, keys: coarse ? '' : 'Weiter mit Leertaste oder P' });
    pauseBtn.disabled = true;
    go.textContent = 'Weiter';
    go.dataset.resume = '1';
    go.focus();
  }
  function resume() {
    delete go.dataset.resume;
    panel.hidden = true; pauseBtn.disabled = false;
    running = true; state = 'play'; last = 0;
    raf = requestAnimationFrame(frame);
  }
  function close() {
    running = false;
    cancelAnimationFrame(raf); cancelAnimationFrame(countRaf);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKeyUp, true);
    document.removeEventListener('visibilitychange', onHide);
    removeEventListener('resize', resize);
    root.remove();
    document.body.classList.remove('game-open');
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    onClose?.();
  }
  function onKey(e) {
    if (e.key === 'Tab') { // Fokus bleibt im Spiel
      const f = [...root.querySelectorAll('button, a[href]')].filter((b) => !b.disabled && b.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      e.stopPropagation();
      return;
    }
    e.stopPropagation(); // nichts davon darf im Hintergrund wirken (←/→, z, Backspace, „fettsack“ …)
    if (e.key === 'Escape') { e.stopImmediatePropagation(); if (running) pause(); else close(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'a') { left = true; e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'd') { right = true; e.preventDefault(); }
    else if (e.key === 'p' && (running || state === 'pause')) { if (running) pause(); else { go.click(); } }
    else if ((e.key === ' ' || e.key === 'Enter') && !panel.hidden && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); go.click(); }
    else if (e.key === ' ') e.preventDefault(); // Leertaste scrollt die Seite dahinter nicht
  }
  function onKeyUp(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a') left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd') right = false;
  }
  function onHide() { if (document.hidden && running) pause(); }
  function move(e) {
    if (!s || !running) return;
    const r = canvas.getBoundingClientRect();
    tx = Math.min(Math.max(e.clientX - r.left, s.trayW / 2), r.width - s.trayW / 2);
  }
  // Steuerung auf der ganzen Spielfläche (auch über der Leiste), Knöpfe ausgenommen
  stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button, a, .game-panel')) return; stage.setPointerCapture?.(e.pointerId); move(e); });
  stage.addEventListener('pointermove', (e) => { if (!e.target.closest('.game-panel')) move(e); });
  go.addEventListener('click', () => { if (go.dataset.resume) resume(); else begin(); });
  pauseBtn.addEventListener('click', pause);
  q('.game-exit').addEventListener('click', close);
  q('.game-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('resize', resize);

  resize();
  s = newState(canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height, { lives });
  tx = s.x;
  hud();
  pauseBtn.disabled = true;
  showPanel('start', {
    title: 'Tablett-Rush',
    body: 'Fang das Mittagessen, bevor es auf dem Boden landet. Viele Treffer in Folge geben Combo-Punkte.',
    legend: true,
    keys: coarse ? 'Mit dem Finger ziehen, um das Tablett zu bewegen' : 'Steuern mit ← → oder der Maus · P Pause · Esc Ende',
  });
  if (best > 0) { kickerEl.textContent = `🏆 Dein Rekord: ${best}`; kickerEl.hidden = false; }
  go.textContent = 'Los geht’s';
  draw();
  go.focus();
  return { close, get state() { return state; }, get started() { return startedOnce; } };
}
