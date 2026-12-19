// Balder: listsidan för Linköping (serverrenderad HTML).
import { request } from '../lib/http.js';

const PAGE = 'https://www.balder.se/lediga-lagenheter/linkoping';
const decode = (s) =>
  String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');
const num = (s) => Number(String(s ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || null;

export default {
  id: 'balder',
  name: 'Balder',
  intervalMinutes: 30,
  async fetch() {
    const html = await request(PAGE);
    const out = [];
    for (const m of html.matchAll(/<a class="no-underline" href="(\/bostader\/[^"]+)">([\s\S]*?)<\/a>/g)) {
      // Plocka ut texterna i kortet i ordning: adress, ort, …, Bostadstyp, X, Storlek, Y m², Z rum, Hyra, N, kr, Tillträde, datum
      const parts = decode(m[2].replace(/<img[^>]*>/g, ''))
        .split(/<[^>]+>/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s && s !== '–');
      const after = (label) => parts[parts.indexOf(label) + 1];
      const type = after('Bostadstyp') ?? '';
      if (!/hyresrätt|student/i.test(type)) continue;
      const size = parts.find((p) => /m²$/.test(p));
      const rooms = parts.find((p) => /\brum\b/.test(p));
      out.push({
        sourceId: m[1].split('/').pop(),
        url: `https://www.balder.se${m[1]}`,
        title: parts[0],
        address: parts[0],
        area: null,
        city: 'Linköping',
        lat: null,
        lng: null,
        kind: /student/i.test(type) ? 'student' : 'hyresratt',
        rent: num(after('Hyra')),
        fee: null,
        price: null,
        sqm: num(size),
        rooms: num(rooms?.match(/(\d+)/)?.[1]),
        moveIn: after('Tillträde') ?? null,
        howToApply: 'Kö: Balder (bostadskö)',
        typeText: `${type} ${rooms ?? ''}`,
        description: '',
        extra: null,
      });
    }
    return out;
  },
};
