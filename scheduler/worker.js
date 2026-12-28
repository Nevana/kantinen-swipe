// Cloudflare Worker: stößt per Cron den Workflow „Speiseplan aktualisieren“ auf GitHub an.
// Ersetzt den unzuverlässigen GitHub-Zeitplan. Der Worker hat keine URL und reagiert nur auf den Cron.
// Benötigt das Secret GITHUB_TOKEN (fine-grained PAT, nur dieses Repo, Berechtigung „Actions: Read and write“).

// Cloudflare-Cron kennt nur UTC (keine Sommerzeit). Der Cron deckt Winter und Sommer ab,
// ob wirklich gestartet wird, entscheidet die Berliner Uhrzeit: Mo–Fr, 9:00 bis 11:59 Uhr.
export function imZeitfenster(date = new Date(), von = 9, bis = 12) {
  const teile = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).map((t) => [t.type, t.value]),
  );
  const stunde = Number(teile.hour);
  return !['Sat', 'Sun'].includes(teile.weekday) && stunde >= von && stunde < bis;
}

export async function dispatch(env, fetchFn = fetch) {
  const { GITHUB_TOKEN: token, GITHUB_REPO: repo, WORKFLOW_FILE: workflow, BRANCH: ref } = env;
  if (!token) throw new Error('Secret GITHUB_TOKEN fehlt (npx wrangler secret put GITHUB_TOKEN)');
  if (!repo || !workflow || !ref) throw new Error('GITHUB_REPO, WORKFLOW_FILE oder BRANCH fehlt in wrangler.toml');

  const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'kantinen-swipe-scheduler',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref }),
  });
  if (res.status !== 204) {
    const text = (await res.text()).replaceAll(token, '***').slice(0, 300);
    throw new Error(`GitHub antwortete ${res.status}: ${text}`);
  }
}

// --- Wächter: Mail, wenn werktags bis 10 Uhr kein Build angekommen ist -------------------------------------------
// Fragt data/index.json der Seite ab (generatedAt = Zeitpunkt des letzten Builds). Der Build läuft nur Mo–Fr 9–12 Uhr,
// deshalb prüft der Wächter einmal um 10:00 Berliner Zeit (die ersten vier Starts sind dann durch), ob generatedAt von heute ist. Das findet fehlgeschlagene
// Läufe, einen ausgefallenen Worker und einen abgelaufenen Token. Die Mail geht über Cloudflare Email Routing (Bindung MAIL).
export const WAECHTER_CRON = '0 8,9 * * mon-fri'; // UTC, muss mit wrangler.toml übereinstimmen

const berlin = (date) => Object.fromEntries(
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map((t) => [t.type, t.value]),
);
const berlinTag = (date) => { const t = berlin(date); return `${t.year}-${t.month}-${t.day}`; };

export function waechterZeit(date = new Date()) {
  return !['Sat', 'Sun'].includes(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short' }).format(date)) && Number(berlin(date).hour) === 10;
}

/** Gibt null zurück, wenn alles in Ordnung ist, sonst den Grund als Text. */
export async function pruefeAktualitaet(env, jetzt = new Date(), fetchFn = fetch) {
  const url = `${(env.SITE_URL || '').replace(/\/$/, '')}/data/index.json?pruefung=${jetzt.getTime()}`;
  if (!env.SITE_URL) throw new Error('SITE_URL fehlt in wrangler.toml');
  let res;
  try {
    res = await fetchFn(url, { headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'kantinen-swipe-scheduler' } });
  } catch (err) {
    return `Die Seite ist nicht erreichbar (${err.message}).`;
  }
  if (!res.ok) return `data/index.json antwortet mit HTTP ${res.status}.`;
  const data = await res.json().catch(() => null);
  const gebaut = new Date(data?.generatedAt);
  if (Number.isNaN(gebaut.getTime())) return 'data/index.json enthält kein gültiges generatedAt.';
  if (berlinTag(gebaut) !== berlinTag(jetzt)) {
    return `Heute wurde noch nicht gebaut. Letzter Build: ${gebaut.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })} Uhr.`;
  }
  return null;
}

// Rohe Mail (UTF-8, Base64-Text), wie sie die Bindung send_email erwartet.
export function rohMail({ from, to, betreff, text, jetzt = new Date() }) {
  const b64 = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str)));
  const koerper = b64(text).replace(/.{1,76}/g, '$&\r\n').trimEnd();
  return [
    `From: Kantinen-Swipe <${from}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${b64(betreff)}?=`,
    `Date: ${jetzt.toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    koerper,
  ].join('\r\n');
}

// Versand über Cloudflare Email Routing (Bindung MAIL, siehe wrangler.toml). Der Empfänger muss dort als Ziel bestätigt sein,
// der Absender auf einer Domain mit aktiviertem Email Routing liegen. MessageKlasse nur für Tests austauschbar.
export async function sendeMail(env, betreff, text, MessageKlasse) {
  const { MAIL: binding, MAIL_FROM: from, MAIL_TO: to } = env;
  if (!binding || !from || !to) throw new Error('Bindung MAIL oder Secret MAIL_FROM / MAIL_TO fehlt');
  const Klasse = MessageKlasse || (await import('cloudflare:email')).EmailMessage;
  await binding.send(new Klasse(from, to, rohMail({ from, to, betreff, text })));
}

export async function waechter(env, jetzt = new Date(), fetchFn = fetch, MessageKlasse) {
  const problem = await pruefeAktualitaet(env, jetzt, fetchFn);
  if (!problem) return false;
  await sendeMail(env, 'Kantinen-Swipe: Speiseplan nicht aktuell', `${problem}\n\nSeite: ${env.SITE_URL}\nPrüfen: GitHub → Actions → „Speiseplan aktualisieren“, danach Worker-Logs bei Cloudflare und das Ablaufdatum des GITHUB_TOKEN.`, MessageKlasse);
  return true;
}

export default {
  async scheduled(event, env) {
    if (event.cron === WAECHTER_CRON) {
      if (waechterZeit(new Date(event.scheduledTime))) await waechter(env, new Date(event.scheduledTime));
      return;
    }
    if (!imZeitfenster(new Date(event.scheduledTime))) return;
    await dispatch(env);
  },
};
