// Mejlnotiser: körs efter insamlingen. Hämtar bekräftade bevakningar och de
// annonser som matchar men inte skickats än, mejlar via Brevo och markerar dem
// som skickade (samma annons skickas aldrig två gånger till samma person).
//
// Miljövariabler: API_URL, INGEST_TOKEN, SITE_URL, BREVO_API_KEY, MAIL_FROM.
// Utan BREVO_API_KEY körs testläge: mejlen skrivs bara ut här.
import { listingsMail, sendMail } from '../worker/mail.js';

const API = (process.env.API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const TOKEN = process.env.INGEST_TOKEN;
const env = { BREVO_API_KEY: process.env.BREVO_API_KEY, MAIL_FROM: process.env.MAIL_FROM };

const SINGLE_MAX = 3; // fler nya än så i samma körning -> ett samlat mejl i stället
const DAILY_LISTING_CAP = 40; // skydd mot mejlstorm (Brevo gratis: 300 mejl/dag totalt)
const DIGEST_HOUR = 7; // svensk tid

if (!TOKEN) {
  console.error('INGEST_TOKEN saknas.');
  process.exit(1);
}

async function api(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`API ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

const stockholm = (ms) => {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms))
    .reduce((o, p) => ((o[p.type] = p.value), o), {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
};

const data = await api('/api/collector/pending');
const site = (process.env.SITE_URL ?? data.site ?? API).replace(/\/$/, '');
const now = stockholm(Date.now());
let mails = 0;

for (const w of data.watches) {
  const who = w.email.replace(/(.).*@/, '$1…@');
  try {
    if (w.mode === 'daily') {
      const last = w.lastDigest ? stockholm(w.lastDigest).date : null;
      if (now.hour < DIGEST_HOUR || last === now.date) continue;
      if (w.listings.length) {
        await sendMail(env, w.email, listingsMail({ site, token: w.token, listings: w.listings, digest: true }));
        mails++;
      }
      await api('/api/collector/sent', { email: w.email, keys: w.listings.map((l) => l.dedup_key), digest: true });
      console.log(`${who}: daglig sammanfattning med ${w.listings.length} lägenheter`);
      continue;
    }

    if (!w.listings.length) continue;
    const room = DAILY_LISTING_CAP - w.sentToday;
    if (room <= 0) {
      console.log(`${who}: taket för i dag är nått, ${w.listings.length} väntar till i morgon`);
      continue;
    }
    const batch = w.listings.slice(0, room);
    if (batch.length <= SINGLE_MAX) {
      for (const l of batch) {
        await sendMail(env, w.email, listingsMail({ site, token: w.token, listings: [l] }));
        await api('/api/collector/sent', { email: w.email, keys: [l.dedup_key] });
        mails++;
      }
    } else {
      await sendMail(env, w.email, listingsMail({ site, token: w.token, listings: batch }));
      await api('/api/collector/sent', { email: w.email, keys: batch.map((l) => l.dedup_key) });
      mails++;
    }
    console.log(`${who}: ${batch.length} nya lägenheter skickade`);
  } catch (e) {
    console.error(`${who}: kunde inte skicka – ${e.message}`);
  }
}
console.log(`Klart: ${mails} mejl ${env.BREVO_API_KEY ? 'skickade' : '(testläge, inget skickat)'}.`);
