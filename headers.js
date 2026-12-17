// Sicherheits-Header für alle Antworten. Von server.js (lokal) und build-static.js (dist/_headers für Cloudflare Pages) genutzt.
// Kein frame-ancestors: die Seite darf eingebettet werden (z. B. als Artifact).
// connect-src: außer der eigenen Seite nur die Supabase-Instanz der anonymen Statistik (falls eingerichtet).
export function securityHeaders(connectOrigin = null) {
  const connect = connectOrigin ? ` connect-src 'self' ${connectOrigin};` : '';
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'self';${connect} img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`,
  };
}
export const SECURITY_HEADERS = securityHeaders();

// Supabase-Einstellungen aus der Umgebung (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) für config.json.
// Nur der öffentliche Schlüssel gehört hierher, nie der geheime (sb_secret_… / service_role).
// Ergebnis: { url, key } oder null (Statistik aus). Wirft bei einem geheimen Schlüssel, damit er nie ausgeliefert wird.
export function supabaseConfig(env = process.env) {
  const rawUrl = (env.SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!rawUrl || !key) return null;
  if (key.startsWith('sb_secret_') || /service_role/.test(jwtRole(key))) throw new Error('SUPABASE_PUBLISHABLE_KEY ist ein geheimer Schlüssel. Nur den öffentlichen (publishable/anon) verwenden.');
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error('SUPABASE_URL ist keine gültige URL'); }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') throw new Error('SUPABASE_URL muss https sein');
  return { url: u.origin, key };
}
function jwtRole(key) {
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role || ''; } catch { return ''; }
}
