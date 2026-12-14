// Easter Egg „Tablett-Rush“: Essen fangen, Angebranntes meiden. Wird erst beim Aufruf nachgeladen (import()).
// Die Spiellogik (step) ist frei von DOM und wird in test/game.test.js geprüft.

export const GOOD = ['🥗', '🍎', '🥕', '🍕', '🍔', '🌮', '🍝', '🍜', '🥐', '🍌', '🥦', '🍟'];
export const BONUS = ['🍰', '🍩']; // selten, 3 Punkte
export const BAD = ['🔥', '🧅', '🌶️']; // fangen kostet ein Leben
export const LIVES = 3;
export const BEST_KEY = 'swipe-game-best'; // neuer Schlüssel, berührt keine bestehenden Nutzerdaten

export function level(score) { return Math.floor(score / 8); }

export function newState(w, h) {
  const trayW = Math.max(84, Math.min(130, w * 0.28));
  return { w, h, trayW, trayH: 26, x: w / 2, items: [], score: 0, lives: LIVES, spawn: 0.4, over: false, caught: 0 };
}

// Ein Zeitschritt (dt in Sekunden). rng liefert Zahlen in [0, 1). Gibt Ereignisse zurück: 'good', 'bonus', 'bad', 'miss', 'over'.
export function step(s, dt, rng = Math.random) {
  const ev = [];
  if (s.over) return ev;
  dt = Math.min(dt, 0.05); // nach Tab-Wechsel nicht springen
  const lv = level(s.score);
  s.spawn -= dt;
  if (s.spawn <= 0) {
    s.spawn = Math.max(0.42, 0.95 - lv * 0.07) * (0.8 + rng() * 0.4);
    const r = rng();
    const badP = Math.min(0.32, 0.14 + lv * 0.02);
    const kind = r < badP ? 'bad' : r < badP + 0.07 ? 'bonus' : 'good';
    const list = kind === 'bad' ? BAD : kind === 'bonus' ? BONUS : GOOD;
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
      if (it.kind === 'bad') { s.lives--; ev.push('bad'); }
      else { const p = it.kind === 'bonus' ? 3 : 1; s.score += p; s.caught++; ev.push(it.kind === 'bonus' ? 'bonus' : 'good'); }
      continue;
    }
    if (it.y - it.size / 2 > s.h) {
      if (it.kind !== 'bad') { s.lives--; ev.push('miss'); }
      continue;
    }
    keep.push(it);
  }
  s.items = keep;
  if (s.lives <= 0) { s.lives = 0; s.over = true; ev.push('over'); }
  return ev;
}

export function startGame({ onClose } = {}) {
  const root = document.createElement('div');
  root.className = 'game';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Tablett-Rush, Minispiel');
  root.innerHTML = `
    <div class="game-hud">
      <span class="game-score" aria-live="off">0</span>
      <span class="game-lives" aria-hidden="true"></span>
      <button type="button" class="game-close sheet-close" aria-label="Spiel schließen">✕</button>
    </div>
    <canvas class="game-canvas" aria-hidden="true"></canvas>
    <div class="game-rotate" role="status">📱 Das Spiel läuft nur hochkant. Bitte Handy drehen.</div>
    <div class="game-panel">
      <div class="game-panel-box">
        <h2 class="game-title">🍽️ Tablett-Rush</h2>
        <p class="game-text"></p>
        <div class="modal-actions">
          <button type="button" class="pill-btn secondary game-exit">Schließen</button>
          <button type="button" class="pill-btn game-go">Los</button>
        </div>
      </div>
    </div>`;
  const q = (c) => root.querySelector(c);
  const canvas = q('.game-canvas'), ctx = canvas.getContext('2d');
  const scoreEl = q('.game-score'), livesEl = q('.game-lives'), panel = q('.game-panel'), text = q('.game-text'), go = q('.game-go');
  const prevFocus = document.activeElement;
  document.body.append(root);
  document.body.classList.add('game-open');

  let s = null, raf = 0, last = 0, running = false, dpr = 1, left = false, right = false;
  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch {}

  const sideways = () => !!matchMedia?.('(orientation: landscape) and (pointer: coarse)').matches;
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    if (s) { s.w = r.width; s.h = r.height; s.x = Math.min(Math.max(s.x, 0), s.w); }
  }
  function hud() {
    scoreEl.textContent = `${s ? s.score : 0} Punkte`;
    livesEl.textContent = '❤️'.repeat(s ? s.lives : LIVES) + '🖤'.repeat(LIVES - (s ? s.lives : LIVES));
  }
  function draw() {
    const { w, h } = s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of s.items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.rot);
      ctx.font = `${it.size}px sans-serif`;
      ctx.fillText(it.emoji, 0, 0);
      ctx.restore();
    }
    ctx.font = `${s.trayW * 0.62}px sans-serif`; // Tablett als Teller
    ctx.fillText('🍽️', s.x, h - 64 - s.trayH / 2 + 8);
  }
  function frame(t) {
    if (!running) return;
    if (sideways()) { last = 0; draw(); raf = requestAnimationFrame(frame); return; } // Querformat am Handy: Pause, bis es wieder hochkant ist
    const dt = last ? (t - last) / 1000 : 0;
    last = t;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    if (dir) s.x = Math.min(Math.max(s.x + dir * s.w * 0.9 * dt, s.trayW / 2), s.w - s.trayW / 2);
    const ev = step(s, dt);
    if (ev.length) hud();
    draw();
    if (s.over) return finish();
    raf = requestAnimationFrame(frame);
  }
  function finish() {
    running = false;
    cancelAnimationFrame(raf);
    const neu = s.score > best;
    if (neu) { best = s.score; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    text.textContent = `${s.score} Punkte${neu && s.score > 0 ? ' · neuer Rekord! 🏆' : ` · Rekord: ${best}`}`;
    go.textContent = 'Nochmal';
    panel.hidden = false;
    go.focus();
  }
  function begin() {
    resize();
    const r = canvas.getBoundingClientRect();
    s = newState(r.width, r.height);
    hud();
    panel.hidden = true;
    running = true;
    last = 0;
    root.dataset.state = 'running';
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
    if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'a') left = true;
    else if (e.key === 'ArrowRight' || e.key === 'd') right = true;
    else if (e.key === 'Tab') return;
    else if ((e.key === 'Enter' || e.key === ' ') && !panel.hidden && document.activeElement?.tagName !== 'BUTTON') begin();
    else return;
    if (e.key !== 'Enter') e.preventDefault();
    e.stopPropagation(); // nicht im Hintergrund swipen (←/→, z, Backspace)
  }
  function onKeyUp(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a') left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd') right = false;
  }
  function onHide() {
    if (document.hidden && running) { // Pause: Panel „Weiter“ statt stillem Weiterlaufen
      running = false; cancelAnimationFrame(raf);
      text.textContent = 'Pause';
      go.textContent = 'Weiter';
      go.dataset.resume = '1';
      panel.hidden = false;
    }
  }
  function move(e) {
    if (!s || !running) return;
    const r = canvas.getBoundingClientRect();
    s.x = Math.min(Math.max(e.clientX - r.left, s.trayW / 2), r.width - s.trayW / 2);
  }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture?.(e.pointerId); move(e); });
  canvas.addEventListener('pointermove', move);
  go.addEventListener('click', () => {
    if (go.dataset.resume) { delete go.dataset.resume; panel.hidden = true; running = true; last = 0; raf = requestAnimationFrame(frame); }
    else begin();
  });
  q('.game-exit').addEventListener('click', close);
  q('.game-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('resize', resize);

  text.textContent = best
    ? `Fang das Essen mit dem Teller: ziehen oder ←/→. Angebranntes (🔥) meiden, nichts fallen lassen. Rekord: ${best}`
    : 'Fang das Essen mit dem Teller: mit dem Finger ziehen oder ←/→. Angebranntes (🔥) meiden, nichts fallen lassen. Drei Leben.';
  resize();
  hud();
  go.focus();
  return { close };
}
