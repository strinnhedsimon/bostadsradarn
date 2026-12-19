// Geokodning via Nominatim enligt användningsreglerna
// (https://operations.osmfoundation.org/policies/nominatim/):
// högst 1 anrop/sekund, identifierande User-Agent, och allt cachas.
import { USER_AGENT } from './http.js';

// Ungefär Linköpings kommun (används för att begränsa träffar).
const VIEWBOX = '15.20,58.62,15.95,58.20';
let last = 0;

export function cleanAddress(address) {
  return (address ?? '')
    .replace(/\.\d+\s*$/, '') // "Rydsvägen 254 C.11" -> "Rydsvägen 254 C"
    .replace(/\s+lgh\s*\d+.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function nominatim(q) {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=se&viewbox=${VIEWBOX}&bounded=1&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'sv' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

/**
 * Fyller i lat/lng för annonser som saknar det. `cache` är en Map från
 * sökfråga -> {lat,lng} eller null (= sökt utan träff). Nya resultat läggs i
 * `cache` och returneras så att de kan sparas i databasen.
 */
export async function geocodeAll(listings, cache, { max = 60 } = {}) {
  const fresh = {};
  let calls = 0;
  for (const l of listings) {
    if (l.lat != null && l.lng != null) continue;
    const candidates = [];
    const street = cleanAddress(l.address);
    if (street) candidates.push(`${street}, ${l.city || 'Linköping'}`);
    if (l.area) candidates.push(`${l.area}, Linköping`);
    for (const q of candidates) {
      const key = q.toLowerCase();
      let hit = cache.get(key);
      if (hit === undefined) {
        if (calls >= max) break; // resten tas nästa körning
        calls++;
        try {
          hit = await nominatim(q);
        } catch (e) {
          console.warn(`  geokodning misslyckades för "${q}": ${e.message}`);
          break;
        }
        cache.set(key, hit);
        fresh[key] = hit;
      }
      if (hit) {
        l.lat = hit.lat;
        l.lng = hit.lng;
        l.approxLocation = q !== candidates[0] || !street;
        break;
      }
    }
  }
  return { fresh, calls };
}
