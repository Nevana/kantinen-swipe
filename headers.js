// Sicherheits-Header für alle Antworten. Von server.js (lokal) und build-static.js (dist/_headers für Cloudflare Pages) genutzt.
// Kein frame-ancestors: die Seite darf eingebettet werden (z. B. als Artifact).
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'",
};
