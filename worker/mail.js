// Mejl: matchning, mallar och utskick via Brevo. Används både av Workern
// (bekräftelsemejl) och av collector/notify.js (notiser).

export const NAME = 'Bostadsradarn';

// ---------- matchning ----------

function km(aLat, aLng, bLat, bLng) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Inflyttning som 'ÅÅÅÅ-MM-DD'. "Omgående" och passerade datum räknas som idag.
// Klarar ISO-datum och svensk text som "1 mars, 2027" eller "19 dec. 2026".
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export function moveInDate(v, today = new Date().toISOString().slice(0, 10)) {
  if (!v) return null;
  const s = String(v).trim().toLowerCase();
  let d = null;
  if (/omgående|snarast|direkt/.test(s)) d = today;
  else if (/^\d{4}-\d{2}-\d{2}/.test(s)) d = s.slice(0, 10);
  else {
    const m = /(\d{1,2})\s+([a-zåäö]+)\.?,?\s+(\d{4})/.exec(s);
    const mi = m ? MONTHS.indexOf(m[2].slice(0, 3)) : -1;
    if (mi >= 0) d = `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return d && d < today ? today : d;
}

export function matches(l, c) {
  if (l.lat == null || l.lng == null) return false;
  if (km(c.lat, c.lng, l.lat, l.lng) > c.radiusKm) return false;
  if (c.kinds && !c.kinds.includes(l.kind)) return false;
  const cost = l.kind === 'bostadsratt' ? l.fee : l.rent;
  if (c.minCost && (cost == null || cost < c.minCost)) return false;
  if (c.maxCost && (cost == null || cost > c.maxCost)) return false;
  if (c.maxPrice && l.kind === 'bostadsratt' && (l.price == null || l.price > c.maxPrice)) return false;
  if (c.minSqm && (l.sqm == null || l.sqm < c.minSqm)) return false;
  if (c.maxSqm && (l.sqm == null || l.sqm > c.maxSqm)) return false;
  if (c.minRooms && (l.rooms == null || l.rooms < c.minRooms)) return false;
  if (c.maxRooms && (l.rooms == null || l.rooms > c.maxRooms)) return false;
  if (c.moveFrom || c.moveTo) {
    const d = moveInDate(l.move_in);
    if (!d) return c.moveNoDate !== false;
    if (c.moveFrom && d < c.moveFrom) return false;
    if (c.moveTo && d > c.moveTo) return false;
  }
  return true;
}

export function validCriteria(c) {
  if (!c || typeof c !== 'object') return null;
  const n = (v, min, max) => (v === undefined || v === null || v === '' ? undefined : Number.isFinite(+v) && +v >= min && +v <= max ? +v : NaN);
  const out = {
    lat: n(c.lat, 57.5, 59.5),
    lng: n(c.lng, 14.5, 16.8),
    radiusKm: n(c.radiusKm, 0.5, 15),
    kinds: Array.isArray(c.kinds) ? c.kinds.filter((k) => ['hyresratt', 'student', 'bostadsratt'].includes(k)) : undefined,
  };
  for (const k of ['minCost', 'maxCost', 'maxPrice', 'minSqm', 'maxSqm', 'minRooms', 'maxRooms']) out[k] = n(c[k], 0, 1e9);
  const date = (v) => (v === undefined || v === null || v === '' ? undefined : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : NaN);
  out.moveFrom = date(c.moveFrom);
  out.moveTo = date(c.moveTo);
  if (out.moveFrom || out.moveTo) out.moveNoDate = c.moveNoDate !== false;
  if ([out.lat, out.lng, out.radiusKm].some((v) => !Number.isFinite(v))) return null;
  if (Object.values(out).some((v) => Number.isNaN(v))) return null;
  if (!out.kinds?.length) return null;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

// ---------- formatering ----------

const nf = new Intl.NumberFormat('sv-SE');
const kr = (n) => (n == null ? '–' : nf.format(Math.round(n)));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const kindName = { hyresratt: 'Hyresrätt', student: 'Studentbostad', bostadsratt: 'Bostadsrätt' };
const RED = '#a3122a';
const METHOD = { queue: '#c4152f', first: '#1d7547', lottery: '#2551a3', sublet: '#a35f00', sale: '#34333b' };

function method(l) {
  const t = (l.how_to_apply || '').toLowerCase();
  if (l.kind === 'bostadsratt' || t.includes('till salu')) return 'sale';
  if (t.includes('först till kvarn') || t.includes('intresseanmälan')) return 'first';
  if (t.includes('lott')) return 'lottery';
  if (t.includes('andrahand')) return 'sublet';
  return 'queue';
}

export function describeCriteria(c) {
  const parts = [`${String(c.radiusKm).replace('.', ',')} km runt vald punkt`];
  parts.push(c.kinds.length === 3 ? 'alla typer' : c.kinds.map((k) => kindName[k].toLowerCase()).join(', '));
  if (c.minCost || c.maxCost) parts.push(`${kr(c.minCost ?? 0)}–${c.maxCost ? kr(c.maxCost) : '∞'} kr/mån`);
  if (c.maxPrice) parts.push(`pris högst ${kr(c.maxPrice)} kr`);
  if (c.minSqm || c.maxSqm) parts.push(`${c.minSqm ?? 0}–${c.maxSqm ?? '∞'} kvm`);
  if (c.minRooms || c.maxRooms) parts.push(`${c.minRooms ?? 1}–${c.maxRooms ?? '∞'} rum`);
  if (c.moveFrom || c.moveTo) parts.push(moveText(c));
  return parts.join(' · ');
}

const dayText = (d) => new Date(d + 'T12:00').toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });
export function moveText(c) {
  const range = c.moveFrom && c.moveTo ? `inflytt ${dayText(c.moveFrom)}–${dayText(c.moveTo)}` : c.moveFrom ? `inflytt tidigast ${dayText(c.moveFrom)}` : `inflytt senast ${dayText(c.moveTo)}`;
  return range + (c.moveNoDate === false ? '' : ' (eller okänt datum)');
}

function factsText(l) {
  const sale = l.kind === 'bostadsratt';
  return [
    sale ? `${l.price == null ? 'Pris ej satt' : `Pris ${kr(l.price)} kr`}, avgift ${kr(l.fee)} kr/mån` : `${kr(l.rent)} kr/mån`,
    l.rooms != null ? `${String(l.rooms).replace('.', ',')} rum` : null,
    l.sqm != null ? `${String(l.sqm).replace('.', ',')} kvm` : null,
    l.move_in ? `inflytt ${l.move_in}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function cardHtml(l) {
  const m = METHOD[method(l)];
  const sale = l.kind === 'bostadsratt';
  const big = sale ? (l.price == null ? 'Pris ej satt' : `${kr(l.price)} kr`) : `${kr(l.rent)} kr/mån`;
  const facts = [
    sale ? `Avgift ${kr(l.fee)} kr/mån` : kindName[l.kind],
    l.rooms != null ? `${String(l.rooms).replace('.', ',')} rum` : null,
    l.sqm != null ? `${String(l.sqm).replace('.', ',')} kvm` : null,
    l.move_in ? `Inflytt ${esc(l.move_in)}` : null,
  ].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e3dcda">
    <tr><td style="background:${m};color:#fff;padding:8px 16px;font:800 15px/1.3 Arial,sans-serif">${esc(l.how_to_apply || 'Okänt sätt att söka')}</td></tr>
    <tr><td style="padding:14px 16px 4px;font:800 28px/1.1 Arial Narrow,Arial,sans-serif;color:#1a1413">${big}</td></tr>
    <tr><td style="padding:0 16px 10px;font:14px/1.5 Arial,sans-serif;color:#5a4f4d">${facts}</td></tr>
    <tr><td style="padding:0 16px;font:700 16px/1.3 Arial,sans-serif;color:#1a1413">${esc(l.address ?? l.title)}</td></tr>
    <tr><td style="padding:2px 16px 0;font:14px/1.4 Arial,sans-serif;color:#5a4f4d">${esc([l.area, l.city].filter(Boolean).join(', '))}</td></tr>
    ${l.extra ? `<tr><td style="padding:6px 16px 0;font:13px/1.4 Arial,sans-serif;color:#5a4f4d">${esc(l.extra)}</td></tr>` : ''}
    <tr><td style="padding:12px 16px 16px;font:13px/1.4 Arial,sans-serif;color:#5a4f4d">Källa: ${esc(l.sourceName ?? l.source)} &nbsp; <a href="${esc(l.url)}" style="color:${m};font-weight:700">Till annonsen</a></td></tr>
  </table>`;
}

function frame({ title, intro, body, footer }) {
  return `<!doctype html><html lang="sv"><body style="margin:0;background:#efebea">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efebea"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:${RED};border-radius:8px 8px 0 0;padding:16px 20px;font:800 20px/1 Arial Narrow,Arial,sans-serif;color:#fff">${NAME}</td></tr>
    <tr><td style="background:#fff;padding:20px;font:15px/1.5 Arial,sans-serif;color:#1a1413">
      <h1 style="margin:0 0 8px;font:800 22px/1.2 Arial,sans-serif">${title}</h1>
      ${intro ? `<p style="margin:0;color:#5a4f4d">${intro}</p>` : ''}
    </td></tr>
    <tr><td style="padding:16px 0 0">${body}</td></tr>
    <tr><td style="padding:8px 4px;font:12px/1.5 Arial,sans-serif;color:#5a4f4d">${footer}</td></tr>
  </table></td></tr></table></body></html>`;
}

const footerFor = (site, token) =>
  `Du får det här mejlet för att du startat en bevakning på ${NAME}. <a href="${site}/avregistrera?token=${token}" style="color:#5a4f4d">Avsluta bevakningen</a>.`;

export function confirmMail({ site, token, criteria, mode }) {
  const link = `${site}/bekrafta?token=${token}`;
  const modeText = mode === 'daily' ? 'en daglig sammanfattning' : 'ett mejl per ny lägenhet';
  return {
    subject: 'Bekräfta din bostadsbevakning',
    html: frame({
      title: 'Bekräfta din bevakning',
      intro: `Klicka på knappen så startar bevakningen. Du får ${modeText}.`,
      body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px"><tr><td style="padding:20px;font:14px/1.5 Arial,sans-serif;color:#1a1413">
        <p style="margin:0 0 16px"><b>Bevakar:</b> ${esc(describeCriteria(criteria))}</p>
        <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:12px 20px;border-radius:8px">Starta bevakningen</a>
        <p style="margin:16px 0 0;color:#5a4f4d;font-size:13px">Har du inte bett om det här kan du strunta i mejlet. Inget skickas förrän du bekräftat.</p>
      </td></tr></table>`,
      footer: footerFor(site, token),
    }),
    text: `Bekräfta din bevakning på ${NAME}:\n${link}\n\nBevakar: ${describeCriteria(criteria)}\n\nHar du inte bett om det här kan du strunta i mejlet.`,
  };
}

export function listingsMail({ site, token, listings, digest }) {
  const one = listings.length === 1;
  const subject = one
    ? `Ny lägenhet: ${listings[0].address ?? listings[0].title}, ${factsText(listings[0]).split(' · ')[0]}`
    : `${listings.length} nya lägenheter i ditt område`;
  const title = one ? 'Ny lägenhet i ditt område' : `${listings.length} nya lägenheter${digest ? ' sedan i går' : ''}`;
  return {
    subject,
    html: frame({
      title,
      intro: `Se alla på kartan: <a href="${site}" style="color:${RED}">${site.replace(/^https?:\/\//, '')}</a>`,
      body: listings.map(cardHtml).join(''),
      footer: footerFor(site, token),
    }),
    text:
      listings
        .map((l) => `${l.how_to_apply}\n${l.address ?? l.title}${l.area ? `, ${l.area}` : ''}\n${factsText(l)}\nKälla: ${l.sourceName ?? l.source}\n${l.url}`)
        .join('\n\n') + `\n\nAvsluta bevakningen: ${site}/avregistrera?token=${token}`,
    unsubscribe: `${site}/avregistrera?token=${token}`,
  };
}

// ---------- utskick ----------

/** Skickar via Brevo. Utan API-nyckel loggas mejlet bara (testläge). */
export async function sendMail(env, to, mail) {
  if (!env.BREVO_API_KEY) {
    console.log(`[TESTLÄGE – inget skickat] Till: ${to} | Ämne: ${mail.subject}\n${mail.text}\n`);
    return { dryRun: true };
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: NAME, email: env.MAIL_FROM },
      to: [{ email: to }],
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
      headers: mail.unsubscribe ? { 'List-Unsubscribe': `<${mail.unsubscribe}>` } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Brevo svarade ${res.status}: ${await res.text()}`);
  return res.json();
}
