// Victoriahem: samma sökning som sidan "Ledigt just nu" gör (Umbraco/Vitec),
// filtrerad på Linköping. Sidan kräver formulärets säkerhetstoken, som vi hämtar
// från sidan precis som en webbläsare.
import { request } from '../lib/http.js';

const BASE = 'https://www.victoriahem.se';
const unescape = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
const text = (s) => unescape(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const num = (s) => Number(String(s).replace(/[^\d,]/g, '').replace(',', '.')) || null;

export default {
  id: 'victoriahem',
  name: 'Victoriahem',
  intervalMinutes: 30,
  async fetch() {
    const page = await request(`${BASE}/sok-ledigt/ledigt-just-nu/`, { withHeaders: true });
    const html = page.text;
    const token = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/)?.[1];
    if (!token) throw new Error('Hittade ingen säkerhetstoken på söksidan (sidan kan ha ändrats)');
    const cookie = page.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

    const form = new URLSearchParams({
      'Filters[Cities][]': 'LINKOPINGORT',
      'Filters[SearchType]': '1',
      pageNo: '1',
      pageSize: '200',
      orderBy: '',
      DisplayType: 'list',
      __RequestVerificationToken: token,
    });
    const res = await request(`${BASE}/umbraco/surface/VitecSurface/FilterObjects/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie },
      body: form,
      json: true,
    });
    const view = res?.partialView ?? '';
    const out = [];
    for (const m of view.matchAll(/<a href="([^"]+)"[^>]*class="object-card-link">([\s\S]*?)<\/a>/g)) {
      const cells = [...m[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => text(x[1]));
      const [address, place, rooms, size, rent, avail] = cells;
      const [city, area] = (place ?? '').split(' - ');
      if (city && !/link[öo]ping/i.test(city)) continue;
      out.push({
        sourceId: m[1].split('/').pop(),
        url: m[1],
        title: address,
        address,
        area: area ?? null,
        city: 'Linköping',
        lat: null,
        lng: null,
        kind: 'hyresratt',
        rent: num(rent),
        fee: null,
        price: null,
        sqm: num(size?.replace(/m\s*2/, '')),
        rooms: num(rooms),
        moveIn: avail?.replace(/\)$/, '') || null,
        howToApply: 'Intresseanmälan hos Victoriahem (ingen kö)',
        typeText: '',
        description: '',
        extra: null,
      });
    }
    if (!out.length && !/totalItemCount/.test(JSON.stringify(res))) throw new Error('Oväntat svar från sökningen');
    return out;
  },
};
