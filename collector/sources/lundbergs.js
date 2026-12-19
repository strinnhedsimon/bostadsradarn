// Lundbergs Fastigheter: sidan "Lediga lägenheter" har alla lägenheter
// inbäddade som JSON (Next.js), med koordinater.
import { request } from '../lib/http.js';

const PAGE = 'https://www.lundbergsfastigheter.se/lediga-lagenheter';

function findItems(v) {
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findItems(x);
      if (r) return r;
    }
  } else if (v && typeof v === 'object') {
    if (Array.isArray(v.livingItems)) return v.livingItems;
    for (const x of Object.values(v)) {
      const r = findItems(x);
      if (r) return r;
    }
  }
  return null;
}

export default {
  id: 'lundbergs',
  name: 'Lundbergs Fastigheter',
  intervalMinutes: 30,
  async fetch() {
    const html = await request(PAGE);
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error('Hittade ingen annonsdata (sidan kan ha ändrats)');
    const items = findItems(JSON.parse(m[1]));
    if (!items) throw new Error('Hittade ingen lista med lägenheter');
    return items
      .filter((x) => /link[öo]ping/i.test(x.addressCity ?? ''))
      .map((x) => ({
        sourceId: x.marketObjectId,
        url: `https://www.lundbergsfastigheter.se/lediga-lagenheter/linkoping/${x.marketObjectId}`,
        title: x.address,
        address: x.address,
        area: x.propertyIdValue ? `Kv. ${x.propertyIdValue}` : null,
        city: 'Linköping',
        lat: x.latitude ?? null,
        lng: x.longitude ?? null,
        kind: 'hyresratt',
        rent: x.adjustedRent ?? x.rent ?? null,
        fee: null,
        price: null,
        sqm: x.area ?? null,
        rooms: x.rooms ?? null,
        moveIn: x.accessDate ? new Date(x.accessDate).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' }) : null,
        howToApply: 'Intresseanmälan hos Lundbergs (ingen kö)',
        typeText: x.roomsEnt?.name ?? '',
        description: '',
        extra: null,
      }));
  },
};
