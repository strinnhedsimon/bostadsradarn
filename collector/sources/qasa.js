// Qasa (andrahand). Läser den publika söksidan för Linköping utan filter-
// parametrar (robots.txt förbjuder filtrerade sök-URL:er).
// Qasa skyddar sajten med en bot-kontroll. Då kastar request() BlockedError och
// källan pausas automatiskt; vi försöker inte ta oss förbi kontrollen.
import { request } from '../lib/http.js';

const PAGE = 'https://qasa.se/se/sv/find-home/sweden/linkoping-kommun';

export default {
  id: 'qasa',
  name: 'Qasa',
  intervalMinutes: 30,
  async fetch() {
    const html = await request(PAGE);
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error('Hittade ingen annonsdata på sidan (sidan kan ha ändrats)');
    const json = JSON.parse(m[1]);
    // Leta upp annonsobjekt var de än ligger i sidans data.
    const homes = [];
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v && typeof v === 'object') {
        if (v.__typename === 'Home' && v.id) homes.push(v);
        Object.values(v).forEach(walk);
      }
    };
    walk(json);
    return homes.map((h) => ({
      sourceId: String(h.id),
      url: `https://qasa.se/se/sv/home/${h.id}`,
      title: h.title ?? h.location?.route ?? 'Lägenhet',
      address: [h.location?.route, h.location?.streetNumber].filter(Boolean).join(' ') || null,
      area: h.location?.locality ?? null,
      city: 'Linköping',
      lat: h.location?.latitude ?? null,
      lng: h.location?.longitude ?? null,
      kind: 'hyresratt',
      rent: h.rent ?? h.tenantBaseFee ?? null,
      fee: null,
      price: null,
      sqm: h.squareMeters ?? null,
      rooms: h.roomCount ?? null,
      moveIn: h.duration?.startAsap ? 'Snarast' : h.duration?.startOptimal ?? null,
      howToApply: 'Andrahand via Qasa',
      typeText: [h.type, h.shared ? 'delat boende' : ''].join(' '),
      description: h.description ?? '',
      extra: h.duration?.endUfn === false ? 'Tidsbegränsat' : null,
    }));
  },
};
