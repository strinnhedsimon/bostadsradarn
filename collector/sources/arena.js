// Gemensam läsare för Vitec Arena ("Mina sidor"-plattformen, sidan /ledigt/lagenhet)
// som flera hyresvärdar använder. Läser objektkorten i HTML och bläddrar sidvis.
import { request } from '../lib/http.js';

const decode = (s) =>
  String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');
const text = (s) => decode((s ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const num = (s) => Number(String(s ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || null;

function parseCards(html, base) {
  const out = [];
  const parts = html.split(/data-cy="rentalobject-card-/).slice(1);
  for (const part of parts) {
    const id = part.slice(0, part.indexOf('"'));
    const get = (re) => part.match(re)?.[1];
    const address = text(get(/<h2[^>]*>([\s\S]*?)<\/h2>/));
    const heads = [...part.matchAll(/header3-font">([\s\S]*?)<\/div>/g)].map((m) => text(m[1]));
    const rent = heads.find((h) => /kr/.test(h));
    const size = heads.find((h) => /m\s*2|m²/.test(h));
    const roomsText = text(get(/<p class="mb-1 col-12">([\s\S]*?)<\/p>/));
    const place = text(get(/rentalobject-area-[^"]+"[^>]*>([\s\S]*?)<\/p>/)).replace(/^Område:\s*/, '');
    const avail = text(get(/tag-available[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span><\/span>/)).replace(/^Tillgänglig fr\.o\.m\s*/i, '');
    const href = get(/href="(\/ledigt\/detalj\/[^"]+)"/);
    out.push({ id, address, rent, size, roomsText, place, avail, url: href ? new URL(href, base).href : base });
  }
  return out;
}

export function arenaSource({ id, name, base, howToApply, cityFilter = /link[öo]ping/i, defaultCity = 'Linköping', intervalMinutes = 30 }) {
  return {
    id,
    name,
    intervalMinutes,
    async fetch() {
      const seen = new Map();
      for (let page = 1; page <= 10; page++) {
        const html = await request(`${base}/ledigt/lagenhet${page > 1 ? `?page=${page}` : ''}`);
        const cards = parseCards(html, base);
        const before = seen.size;
        for (const c of cards) seen.set(c.id, c);
        if (!cards.length || seen.size === before || !/[?&]page=\d+/.test(html)) break;
      }
      const out = [];
      for (const c of seen.values()) {
        // Område skrivs ofta som "Ort - Område"; utan ort antas hyresvärdens hemort.
        const [maybeCity, ...rest] = c.place.split(' - ');
        const city = rest.length ? maybeCity : defaultCity;
        if (!cityFilter.test(city)) continue;
        out.push({
          sourceId: c.id,
          url: c.url,
          title: c.address,
          address: c.address,
          area: rest.length ? rest.join(' - ') : c.place || null,
          city: 'Linköping',
          lat: null,
          lng: null,
          kind: /student/i.test(c.roomsText) ? 'student' : 'hyresratt',
          rent: num(c.rent),
          fee: null,
          price: null,
          sqm: num(c.size?.replace(/m\s*2|m²/, '')),
          rooms: num(c.roomsText.match(/(\d+)\s*rum/i)?.[1]),
          moveIn: /^nu$/i.test(c.avail) ? 'Omgående' : c.avail || null,
          howToApply,
          typeText: c.roomsText,
          description: '',
          extra: null,
        });
      }
      return out;
    },
  };
}
