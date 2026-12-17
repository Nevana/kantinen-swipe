// Easter Egg „Tablett-Rush“: Essen fangen, Angebranntes und Verdorbenes meiden. Wird erst beim Aufruf nachgeladen (import()).
// Die Spiellogik (newState, step, addScore, rank) ist frei von DOM und wird in test/game.test.js geprüft.
// Alle Farben kommen aus den CSS-Variablen der Seite (Farbthema, Hell/Dunkel), nichts ist fest verdrahtet.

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
    const size = 34 + rng() * 8;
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

// ---------- Oberfläche ----------
// opts: onClose, onScore(s, sekunden) -> Promise<{ week, all } | null> (Bestenliste, optional), lives/rng (nur für Tests), countdown (Standard an).
export function startGame({ onClose, onScore, lives = LIVES, rng = Math.random, countdown = true } = {}) {
  const root = document.createElement('div');
  root.className = 'game';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Tablett-Rush, Minispiel');
  root.innerHTML = `
    <div class="game-hud">
      <div class="game-row">
        <span class="game-chip game-score">0</span>
        <span class="game-chip game-lives" aria-hidden="true"></span>
        <span class="game-spacer"></span>
        <button type="button" class="game-icon game-pause" aria-label="Pause" title="Pause">II</button>
        <button type="button" class="game-icon game-close" aria-label="Spiel schließen" title="Schließen">✕</button>
      </div>
      <div class="game-row game-row2">
        <span class="game-chip game-level"></span>
        <span class="game-chip game-combo"></span>
        <span class="game-chip game-best"></span>
      </div>
    </div>
    <canvas class="game-canvas" aria-hidden="true"></canvas>
    <div class="game-rotate" role="status">📱 Das Spiel läuft nur hochkant. Bitte Handy drehen.</div>
    <div class="game-panel">
      <div class="game-panel-box">
        <h2 class="game-title"></h2>
        <p class="game-text"></p>
        <div class="game-stats" hidden></div>
        <ol class="game-top" hidden></ol>
        <p class="game-rank" hidden></p>
        <div class="modal-actions">
          <button type="button" class="pill-btn secondary game-exit">Schließen</button>
          <button type="button" class="pill-btn game-go">Los</button>
        </div>
      </div>
    </div>`;
  const q = (c) => root.querySelector(c);
  const canvas = q('.game-canvas'), ctx = canvas.getContext('2d');
  const scoreEl = q('.game-score'), livesEl = q('.game-lives'), panel = q('.game-panel'), text = q('.game-text'), go = q('.game-go');
  const titleEl = q('.game-title'), statsEl = q('.game-stats'), topEl = q('.game-top'), rankEl = q('.game-rank');
  const levelEl = q('.game-level'), comboEl = q('.game-combo'), bestEl = q('.game-best'), pauseBtn = q('.game-pause');
  const prevFocus = document.activeElement;
  const still = !!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.dataset.still = still ? '1' : '0';
  document.body.append(root);
  document.body.classList.add('game-open');

  // Farben aus dem aktuellen Farbthema (Hell/Dunkel eingeschlossen)
  const cs = getComputedStyle(root);
  const col = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  const C = { accent: col('--accent', '#2761d6'), accentText: col('--accent-text', '#2761d6'), like: col('--like-text', '#157f43'), nope: col('--nope', '#e5484d'), text: col('--text', '#1b1d22'), bg: col('--bg', '#ffffff') };

  let s = null, raf = 0, last = 0, running = false, dpr = 1, left = false, right = false, state = 'start';
  let tx = 0, tilt = 0, scroll = 0, clock = 0, shake = 0, flash = 0, bump = 0, count = 0;
  let parts = [], pops = [], toast = null, top = [], best = 0, startedOnce = false, played = 0; // played: Spielzeit in Sekunden ohne Countdown und Pause
  try { top = cleanTop(JSON.parse(localStorage.getItem(TOP_KEY))); } catch {}
  try { best = Math.max(Number(localStorage.getItem(BEST_KEY)) || 0, top[0] || 0); } catch { best = top[0] || 0; }
  const sideways = () => !!matchMedia?.('(orientation: landscape) and (pointer: coarse)').matches;

  // Emojis einmal vorrendern: fillText mit wechselnder Schrift pro Frame ist auf Handys langsam.
  const sprites = new Map();
  function sprite(emoji, size) {
    const px = Math.round(size);
    const key = `${emoji}|${px}|${dpr}`;
    let c = sprites.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = Math.ceil(px * 1.5 * dpr);
      const g = c.getContext('2d');
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${px * dpr}px sans-serif`;
      g.fillText(emoji, c.width / 2, c.height / 2);
      sprites.set(key, c);
    }
    return c;
  }
  function blit(emoji, size, x, y, rot = 0, sx = 1, sy = 1, alpha = 1) {
    const c = sprite(emoji, size);
    const w = c.width / dpr, h = c.height / dpr;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.drawImage(c, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Hintergrund: laufendes Tischdecken-Karo, treibende Essens-Silhouetten und eine Farbtönung, die mit jeder Stufe wechselt.
  const BG_FOOD = ['🍕', '🥕', '🍳', '🥨', '🍜', '🍅', '🥐', '🧀'];
  const bgItems = BG_FOOD.map((e, i) => ({ e, x: (i * 0.137 + 0.08) % 1, y: (i * 0.29) % 1, v: 14 + (i % 4) * 6, ph: i * 1.7, size: 46 + (i % 3) * 14 }));
  function drawBg() {
    const { w, h } = s;
    const tile = 52;
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = C.accent;
    const off = still ? 0 : scroll % (tile * 2);
    for (let row = -2; row * tile - off < h + tile; row++) {
      for (let c2 = 0; c2 * tile < w; c2++) {
        if ((row + c2) % 2 === 0) continue;
        ctx.fillRect(c2 * tile, row * tile + off, tile, tile);
      }
    }
    const tints = [C.accent, C.like, C.nope];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, tints[s.lv % 3]);
    grad.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (const b of bgItems) {
      const y = still ? b.y * h : (((b.y * h - clock * b.v) % (h + 100)) + h + 100) % (h + 100) - 50;
      const x = b.x * w + (still ? 0 : Math.sin(clock * 0.6 + b.ph) * 14);
      blit(b.e, b.size, x, y, still ? 0 : Math.sin(clock * 0.4 + b.ph) * 0.3, 1, 1, 0.14);
    }
    ctx.globalAlpha = 1;
  }
  function drawFx() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of parts) blit(p.e, 15, p.x, p.y, p.r, 1, 1, Math.max(0, p.life * 1.6));
    for (const p of pops) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `800 ${p.big ? 22 : 18}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = C.bg; ctx.fillStyle = p.color;
      const x = Math.min(Math.max(p.x, 70), s.w - 70);
      ctx.strokeText(p.text, x, p.y);
      ctx.fillText(p.text, x, p.y);
    }
    ctx.globalAlpha = 1;
    if (flash > 0) { ctx.globalAlpha = Math.min(0.3, flash * 0.6); ctx.fillStyle = C.nope; ctx.fillRect(0, 0, s.w, s.h); ctx.globalAlpha = 1; }
  }
  function draw() {
    const { w, h } = s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (shake > 0 && !still) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 8 * shake);
    drawBg();
    for (const it of s.items) blit(it.emoji, it.size, it.x, it.y, it.rot);
    const squash = 1 + bump * 0.18;
    blit('🍽️', s.trayW * 0.62, s.x, h - 64 - s.trayH / 2 + 8, tilt, 1 / squash, squash); // Teller kippt in Fahrtrichtung, federt beim Fangen
    drawFx();
    if (count > 0) { // Countdown 3 · 2 · 1
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 96px system-ui, sans-serif';
      ctx.lineWidth = 8; ctx.strokeStyle = C.bg; ctx.fillStyle = C.accentText;
      ctx.strokeText(String(Math.ceil(count)), w / 2, h * 0.4);
      ctx.fillText(String(Math.ceil(count)), w / 2, h * 0.4);
    }
    ctx.restore();
    if (!count && (s.coffee > 0 || s.heavy > 0)) { // laufende Effekte als Beschriftung oben im Spielfeld
      const label = [s.coffee > 0 ? `☕ Koffein ×${BOOST}` : '', s.heavy > 0 ? '😴 Schwer im Magen' : ''].filter(Boolean).join('  ');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = C.bg; ctx.fillStyle = C.accentText;
      ctx.strokeText(label, w / 2, 18);
      ctx.fillText(label, w / 2, 18);
    }
    if (toast && toast.life > 0) { // Stufenhinweis, ohne Bewegung
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.min(1, toast.life);
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = C.bg; ctx.fillStyle = C.accentText;
      ctx.strokeText(toast.text, w / 2, h * 0.22);
      ctx.fillText(toast.text, w / 2, h * 0.22);
      ctx.globalAlpha = 1;
    }
  }

  function hud() {
    const n = s ? s.lives : lives, max = s ? s.maxLives : lives;
    scoreEl.textContent = String(s ? s.score : 0);
    scoreEl.setAttribute('aria-label', `${s ? s.score : 0} Punkte`);
    livesEl.textContent = '❤️'.repeat(n) + '🖤'.repeat(max - n);
    const lv = s ? s.lv : 0;
    const nm = document.createElement('span');
    nm.className = 'game-lvname';
    nm.textContent = ` · ${levelName(lv)}`;
    levelEl.replaceChildren(`Stufe ${lv + 1}`, nm); // auf ganz schmalen Handys entfällt der Name per CSS
    const m = s ? mult(s.combo) : 1;
    comboEl.textContent = s && s.combo >= 2 ? `Combo ${s.combo} · ×${m}` : 'Combo ×1';
    comboEl.classList.toggle('hot', m > 1);
    bestEl.textContent = `🏆 ${Math.max(best, s ? s.score : 0)}`;
  }
  function resize() {
    const r = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (s && ratio === dpr && Math.abs(r.width - s.w) < 1 && Math.abs(r.height - s.h) < 1) return; // nichts geändert: kein Neuaufbau, kein Ruck
    dpr = ratio;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    sprites.clear();
    if (s) { s.w = r.width; s.h = r.height; s.x = Math.min(Math.max(s.x, 0), s.w); tx = s.x; }
  }

  function effects(log) {
    const reduce = still;
    for (const l of log) {
      if (l.ev === 'good' || l.ev === 'bonus') {
        bump = 1;
        pops.push({ x: l.x, y: l.y - 20, text: l.text, color: C.like, life: 0.9, big: l.ev === 'bonus' });
        if (!reduce) for (let i = 0; i < 6; i++) parts.push({ e: l.ev === 'bonus' ? '✨' : '•', x: l.x, y: l.y, vx: (Math.random() - 0.5) * 220, vy: -80 - Math.random() * 160, r: 0, life: 0.6 });
      } else if (l.ev === 'bad' || l.ev === 'miss') {
        pops.push({ x: l.x, y: l.y - 20, text: l.text, color: C.nope, life: 0.9 });
        if (l.ev === 'bad') { flash = 1; shake = 1; navigator.vibrate?.(40); }
      } else if (l.ev === 'heart' || l.ev === 'coffee' || l.ev === 'heavy') {
        pops.push({ x: l.x, y: l.y - 20, text: l.text, color: C.accentText, life: 1, big: true });
      } else if (l.ev === 'level') {
        toast = { text: l.text, life: 2.2 };
      } else if (l.ev === 'over') {
        shake = 1; navigator.vibrate?.(120);
      }
    }
  }
  function tickFx(dt) {
    scroll += dt * (36 + (s ? s.lv : 0) * 12);
    clock += dt;
    shake = Math.max(0, shake - dt * 3);
    flash = Math.max(0, flash - dt * 2.5);
    bump = Math.max(0, bump - dt * 6);
    if (toast) toast.life -= dt;
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.life -= dt; }
    for (const p of pops) { p.y -= 40 * dt; p.life -= dt; }
    parts = parts.filter((p) => p.life > 0);
    pops = pops.filter((p) => p.life > 0);
  }

  function frame(t) {
    if (!running) return;
    if (sideways()) { last = 0; draw(); raf = requestAnimationFrame(frame); return; } // Querformat am Handy: Pause, bis es wieder hochkant ist
    const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
    last = t;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir) tx = Math.min(Math.max(tx + dir * s.w * 0.9 * dt, s.trayW / 2), s.w - s.trayW / 2);
    const px = s.x;
    s.x += (tx - s.x) * Math.min(1, dt * 22); // Teller folgt weich, nicht ruckartig
    if (dt) tilt += ((Math.max(-0.35, Math.min(0.35, (s.x - px) / dt * 0.0006))) - tilt) * Math.min(1, dt * 12);
    tickFx(dt);
    if (count > 0) { count -= dt; if (count <= 0) { count = 0; s.spawn = 0.2; } }
    else {
      played += dt;
      const ev = step(s, dt, rng);
      if (ev.length) { effects(s.log); s.log = []; hud(); }
    }
    draw();
    if (s.over) return finish();
    raf = requestAnimationFrame(frame);
  }

  function showPanel(mode, { title, body, stats, topList }) {
    state = mode;
    titleEl.textContent = title;
    text.textContent = body;
    statsEl.hidden = !stats;
    statsEl.replaceChildren();
    for (const [k, v] of stats || []) {
      const d = document.createElement('div');
      const b = document.createElement('b'); b.textContent = v;
      const sm = document.createElement('span'); sm.textContent = k;
      d.append(b, sm); statsEl.append(d);
    }
    topEl.hidden = !topList || !topList.length;
    topEl.replaceChildren();
    for (const [n, hi] of topList || []) { const li = document.createElement('li'); li.textContent = `${n} Punkte`; if (hi) li.className = 'new'; topEl.append(li); }
    rankEl.hidden = true;
    panel.hidden = false;
    pauseBtn.disabled = true;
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
    showPanel('over', {
      title: hi ? '🏆 Neuer Rekord!' : 'Feierabend',
      body: `${rank(s.score)} · ${s.score} Punkte`,
      stats: [['Gefangen', String(s.caught)], ['Beste Combo', String(s.maxCombo)], ['Stufe', String(s.lv + 1)]],
      topList: top.map((n, i) => [n, i === idx && s.score > 0]),
    });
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
    tx = s.x; tilt = 0; parts = []; pops = []; toast = null; flash = shake = bump = 0; played = 0;
    count = countdown ? 3 : 0;
    if (!countdown) s.spawn = 0.4;
    hud();
    panel.hidden = true;
    pauseBtn.disabled = false;
    running = true; startedOnce = true; state = 'play';
    last = 0;
    root.dataset.state = 'running';
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    if (!running) return;
    running = false; cancelAnimationFrame(raf);
    showPanel('pause', { title: 'Pause', body: `${s.score} Punkte · Stufe ${s.lv + 1}` });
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
    cancelAnimationFrame(raf);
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
      const f = [...root.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent !== null);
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
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture?.(e.pointerId); move(e); });
  canvas.addEventListener('pointermove', move);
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
    title: '🍽️ Tablett-Rush',
    body: 'Fang das Essen mit dem Teller: mit dem Finger ziehen oder ←/→. Angebranntes und Verdorbenes (🔥 🦠 🪰 🪳) meiden, nichts fallen lassen. Viele Treffer in Folge geben Combo-Punkte, ☕ gibt Koffein-Tempo mit Extrapunkten, Deftiges (🍔 🍕 🍟) bremst kurz, ❤️ gibt ein Leben zurück.',
    topList: top.length ? top.map((n, i) => [n, false]) : null,
  });
  go.textContent = 'Los';
  draw();
  go.focus();
  return { close, get state() { return state; }, get started() { return startedOnce; } };
}
