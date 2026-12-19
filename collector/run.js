// Insamling: körs schemalagt (GitHub Actions) eller lokalt med `npm run collect`.
// Hämtar varje källa som är "på tur", filtrerar bort sådant som inte är hela
// lägenheter, geokodar adresser som saknar koordinater och skickar resultatet
// till webbplatsens API, som sparar allt i databasen.
//
// Miljövariabler:
//   API_URL       webbplatsens adress (standard http://localhost:8787)
//   INGEST_TOKEN  hemlig nyckel som API:t kräver för att ta emot data
//   CONTACT_EMAIL (valfri) kontaktadress i User-Agent, rekommenderas av Nominatim
//   FORCE=1       kör alla källor oavsett intervall och paus
//   ONLY=homeq    kör bara en källa
import sources from './sources/index.js';
import { BlockedError } from './lib/http.js';
import { rejectReason } from './lib/filter.js';
import { geocodeAll, cleanAddress } from './lib/geocode.js';

const API = (process.env.API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const TOKEN = process.env.INGEST_TOKEN;
const FORCE = process.env.FORCE === '1';
const ONLY = process.env.ONLY;

if (!TOKEN) {
  console.error('INGEST_TOKEN saknas. Sätt den som miljövariabel (samma värde som i Cloudflare).');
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

const norm = (s) =>
  (s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

function dedupKey(l) {
  const cost = l.rent ?? l.fee ?? l.price ?? 0;
  return `${norm(cleanAddress(l.address))}|${Math.round(l.sqm ?? 0)}|${Math.round(cost / 10)}`;
}

const state = await api('/api/collector/state');
const geocache = new Map(Object.entries(state.geocache ?? {}));
const now = Date.now();

for (const src of sources) {
  if (ONLY && src.id !== ONLY) continue;
  const st = state.sources?.[src.id] ?? {};
  if (!FORCE) {
    if (st.disabled) {
      console.log(`- ${src.name}: avstängd (${st.lastError ?? ''}), hoppar över`);
      continue;
    }
    if (st.pausedUntil && st.pausedUntil > now) {
      console.log(`- ${src.name}: pausad till ${new Date(st.pausedUntil).toISOString()}`);
      continue;
    }
    if (st.lastRunAt && now - st.lastRunAt < (src.intervalMinutes - 2) * 60000) {
      console.log(`- ${src.name}: inte på tur än`);
      continue;
    }
  }

  console.log(`- ${src.name}: hämtar…`);
  // Sammanhang till modulen: vilka annonser vi redan har och sparade uppslag.
  const metaOut = {};
  const ctx = {
    known: new Set(state.known?.[src.id] ?? []),
    meta: (key) => state.meta?.[key] ?? metaOut[key],
    setMeta: (key, value) => (metaOut[key] = value),
  };
  let raw;
  try {
    raw = await src.fetch(ctx);
  } catch (e) {
    const blocked = e instanceof BlockedError;
    console.warn(`  ${blocked ? 'BLOCKERAD' : 'FEL'}: ${e.message}`);
    await api('/api/collector/ingest', { source: src.id, name: src.name, ok: false, blocked, error: e.message });
    continue;
  }

  const keep = [];
  const rejected = [];
  const unchanged = raw.filter((l) => l.keep);
  raw = raw.filter((l) => !l.keep);
  for (const l of raw) {
    const why = rejectReason(l);
    if (why) rejected.push({ sourceId: l.sourceId, url: l.url, title: l.title, reason: why });
    else keep.push(l);
  }
  const { fresh, calls } = await geocodeAll(keep, geocache);
  for (const l of keep) l.dedupKey = dedupKey(l);
  const located = keep.filter((l) => l.lat != null).length;

  const res = await api('/api/collector/ingest', {
    source: src.id,
    name: src.name,
    ok: true,
    listings: [...keep.map(({ description, typeText, ...l }) => l), ...unchanged.map((l) => ({ sourceId: l.sourceId, keep: true }))],
    // Redan loggade bortfiltreringar skickas inte igen (sparar databasskrivningar).
    rejected: rejected.filter((r) => !ctx.known.has(String(r.sourceId))),
    geocache: fresh,
    meta: metaOut,
  });
  console.log(
    `  ${raw.length + unchanged.length} hämtade${unchanged.length ? ` (${unchanged.length} redan kända)` : ''}, ${rejected.length} bortfiltrerade, ${keep.length} sparade ` +
      `(${located} med position, ${calls} nya geokodningar), ${res.new ?? 0} nya, ${res.removed ?? 0} borttagna, ${res.written ?? '?'} databasskrivningar`,
  );
  for (const r of rejected) console.log(`    bortfiltrerad: ${r.title} – ${r.reason}`);
}
