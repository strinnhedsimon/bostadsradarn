// HomeQ: samma sök-API som www.homeq.se använder (POST /api/v3/search).
// Vi söker tre gånger, en per urvalsmetod, så att varje annons får rätt etikett.
import { request } from '../lib/http.js';

const BOUNDS = { min_lat: 58.2, min_lng: 15.2, max_lat: 58.62, max_lng: 15.95 }; // ≈ Linköpings kommun
const MODES = [
  ['queue_points', 'Kö: HomeQ (köpoäng)'],
  ['first_come_first', 'HomeQ – först till kvarn'],
  ['random', 'HomeQ – lottning'],
];

// Hyresvärdar på HomeQ i Linköpingsområdet (bolags-id → namn). Okända id slås upp
// på annonssidan en gång och sparas sedan i databasen (meta-tabellen).
const COMPANIES = {
  5: 'Centria', 18: 'Vasaparken', 40: 'Willhem', 60: 'Sveafastigheter', 200: 'Riksbyggen', 329: 'Slättö Förvaltning',
  554: 'Westergren Förvaltning', 557: 'RE fastigheter', 695: 'Boet Bostad', 743: 'Svanen Fastigheter',
  800: 'HSB Östergötland', 911: 'Mantorps Ängar', 1029: 'A-Gruppen', 1078: 'Gladsheim', 1141: 'Astoria i Linköping',
  1176: 'Reliwe', 1261: 'Enkla Hem', 1406: 'Lidéns Fastigheter', 1475: 'Göta Förvaltning', 3345: 'Pabl Estate',
  3420: 'Botrygg', 3551: 'Linköpings Skogstjänst', 3824: 'Tryggum Fastighets AB', 3901: 'Furhoffska huset',
};
const MAX_LOOKUPS_PER_RUN = 3;

async function landlord(r, ctx, budget) {
  const id = r.references?.company;
  if (id == null) return null;
  if (COMPANIES[id]) return COMPANIES[id];
  const cached = ctx?.meta(`homeq-company:${id}`);
  if (cached) return cached;
  if (budget.left <= 0) return null;
  budget.left--;
  try {
    const html = await request(`https://www.homeq.se${r.uri}`);
    const name = html.match(/"landlord_company":"([^"]+)"/)?.[1];
    if (name) {
      const clean = JSON.parse(`"${name}"`);
      ctx?.setMeta(`homeq-company:${id}`, clean);
      return clean;
    }
  } catch {
    // Namnet är en bonus; annonsen sparas ändå.
  }
  return null;
}

async function search(mode) {
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const body = {
      geo_bounds: BOUNDS,
      queue_points: mode === 'queue_points',
      first_come_first: mode === 'first_come_first',
      random: mode === 'random',
      sorting: 'publish_date.desc',
      page,
      amount: 100,
    };
    const d = await request('https://api.homeq.se/api/v3/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      json: true,
    });
    out.push(...(d.results ?? []));
    if (!d.results?.length || out.length >= (d.total_hits ?? 0)) break;
  }
  return out;
}

export default {
  id: 'homeq',
  name: 'HomeQ',
  intervalMinutes: 15,
  async fetch(ctx) {
    const listings = [];
    const budget = { left: MAX_LOOKUPS_PER_RUN };
    for (const [mode, label] of MODES) {
      for (const r of await search(mode)) {
        if (r.type !== 'individual') continue; // projekt-kort innehåller flera lägenheter utan egen annons
        const student = r.audience === 'student' || r.audience === 'students';
        const owner = await landlord(r, ctx, budget);
        const audience = r.audience && !['everyone', 'student', 'students'].includes(r.audience) ? `Målgrupp: ${r.audience}` : null;
        listings.push({
          sourceId: String(r.id),
          url: `https://www.homeq.se${r.uri}`,
          title: r.title,
          address: r.title,
          area: null,
          city: r.city ?? 'Linköping',
          lat: r.location?.lat ?? null,
          lng: r.location?.lon ?? null,
          kind: student ? 'student' : 'hyresratt',
          rent: r.rent ?? null,
          fee: null,
          price: null,
          sqm: r.area ?? null,
          rooms: r.rooms ?? null,
          moveIn: r.date_access ?? null,
          howToApply: r.is_short_lease ? `${label} · korttidskontrakt` : label,
          typeText: '',
          description: '',
          extra: [owner && `Hyresvärd: ${owner}`, audience].filter(Boolean).join(' · ') || null,
        });
      }
    }
    return listings;
  },
};
