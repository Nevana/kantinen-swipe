// Zum Aktualisieren herunterziehen (Pull-to-Refresh), wie man es aus Mobile-Apps kennt.
// Nötig, weil installierte Web-Apps (Startbildschirm) keine eigene Geste dafür haben und die Seite
// den nativen Überzug per `overscroll-behavior` abschaltet. Lädt die Seite nur neu, an den Bewertungen ändert sich nichts:
// Bewertungen liegen im localStorage.
const SCHWELLE = 80; // px Zugweg bis zum Auslösen
const MAX = 120; // px, so weit folgt die Anzeige dem Finger
const bewegungAus = matchMedia('(prefers-reduced-motion: reduce)');

// Nicht starten auf Karten (dort wird gewischt), in Dialogen/Menüs und wenn die Seite nicht ganz oben ist.
const GESPERRT = '.card, .lightbox:not([hidden]), .sheet:not([hidden]), .modal:not([hidden]), .diet-menu:not([hidden]), .game';

const anzeige = document.createElement('div');
anzeige.className = 'ptr';
anzeige.setAttribute('aria-hidden', 'true');
anzeige.textContent = '↻';
document.body.append(anzeige);

let start = null; // { x, y, aktiv }
let zug = 0;

function zeige(px) {
  zug = px;
  // unter der Kopfleiste ansetzen, damit die Anzeige nicht über Titel und Knöpfen liegt
  anzeige.style.top = `${document.querySelector('.topbar, .stats-head')?.getBoundingClientRect().bottom ?? 0}px`;
  const p = Math.min(1, px / SCHWELLE);
  anzeige.style.setProperty('--ptr-y', `${Math.min(px, MAX) - 30}px`);
  anzeige.style.opacity = String(p);
  anzeige.style.setProperty('--ptr-rot', `${p * 270}deg`);
  anzeige.classList.toggle('bereit', px >= SCHWELLE);
}
function zurueck() {
  anzeige.classList.remove('bereit');
  anzeige.classList.add('zurueck');
  anzeige.style.opacity = '0';
  anzeige.style.setProperty('--ptr-y', '-30px');
  setTimeout(() => anzeige.classList.remove('zurueck'), 250);
  zug = 0;
}

document.addEventListener(
  'touchstart',
  (e) => {
    start = null;
    if (e.touches.length !== 1) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest(GESPERRT)) return;
    if ((document.scrollingElement?.scrollTop ?? window.scrollY) > 0) return;
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY, aktiv: false };
  },
  { passive: true }
);

document.addEventListener(
  'touchmove',
  (e) => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (!start.aktiv) {
      // erst entscheiden, wenn die Richtung klar ist: nach unten und deutlich mehr senkrecht als waagerecht
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) return void (start = null);
      if (dy < 0) return void (start = null);
      if (dy < 10 || dy < Math.abs(dx) * 1.5) return;
      start.aktiv = true;
    }
    zeige(dy * 0.5); // Widerstand: der Finger legt doppelt so viel zurück wie die Anzeige
  },
  { passive: true }
);

function ende() {
  if (!start) return;
  const aktiv = start.aktiv;
  start = null;
  if (!aktiv) return;
  if (zug >= SCHWELLE) {
    anzeige.classList.add('laedt');
    anzeige.setAttribute('aria-hidden', 'false');
    anzeige.setAttribute('role', 'status');
    anzeige.setAttribute('aria-label', 'Seite wird neu geladen');
    anzeige.style.opacity = '1';
    anzeige.style.setProperty('--ptr-y', '20px');
    // kurz die Anzeige zeigen, außer bei „Bewegung reduzieren“
    setTimeout(() => location.reload(), bewegungAus.matches ? 0 : 250);
  } else {
    zurueck();
  }
}
document.addEventListener('touchend', ende, { passive: true });
document.addEventListener('touchcancel', ende, { passive: true });
