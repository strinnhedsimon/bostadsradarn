// Bjurfors (mäklare): bostadsrätter till salu i Linköpings kommun.
// Listan saknar månadsavgift, så varje ny annons läses en gång på sin egen sida;
// kända annonser hämtas inte om.
import { request } from '../lib/http.js';

const BASE = 'https://www.bjurfors.se';
const LIST = `${BASE}/sv/tillsalu/ostergotland/linkoping/?type=Apartment`;
const MAX_NEW_PER_RUN = 12;

const decode = (s) =>
  String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');
const text = (s) =>
  decode(String(s ?? '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const num = (s) => Number(String(s ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || null;

function parseList(html) {
  const out = [];
  for (const m of html.matchAll(/class="c-object-card__link" href="([^"]+)">([\s\S]*?)<\/a>\s*<\/h3>\s*<ul class="c-object-card__meta-list[^"]*">([\s\S]*?)<\/ul>/g)) {
    const place = text(m[2].match(/city-area">([\s\S]*?)<\/span>/)?.[1]);
    const address = text(m[2].match(/__address">([\s\S]*?)<\/span>/)?.[1]);
    const meta = [...m[3].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => text(x[1]));
    const tail = html.slice(m.index + m[0].length, m.index + m[0].length + 400);
    out.push({
      soon: /flag-development/.test(tail),
      path: m[1],
      address,
      area: place.split(',')[0]?.trim() || null,
      city: place.split(',')[1]?.trim() || 'Linköping',
      sqm: num(meta.find((x) => /kvm/.test(x))?.replace('kvm', '')),
      rooms: num(meta.find((x) => /rum/.test(x))?.replace('rum', '')),
      price: num(meta.find((x) => /kr/.test(x))),
    });
  }
  return out;
}

export default {
  id: 'bjurfors',
  name: 'Bjurfors',
  intervalMinutes: 60,
  async fetch(ctx) {
    const cards = new Map();
    for (let page = 1; page <= 8; page++) {
      const html = await request(page === 1 ? LIST : `${LIST}&page=${page}`);
      const found = parseList(html);
      const before = cards.size;
      for (const c of found) cards.set(c.path, c);
      if (!found.length || cards.size === before || !html.includes(`page=${page + 1}`)) break;
    }
    if (!cards.size) throw new Error('Hittade inga objekt i listan (sidan kan ha ändrats)');

    const out = [];
    let fetched = 0;
    for (const c of cards.values()) {
      // Nyproduktion ligger på en egen sajt med fullständig adress.
      const url = new URL(c.path, BASE).href;
      const id = url.replace(/^https:\/\/[^/]+\/(sv\/tillsalu\/)?/, '').replace(/\/$/, '');
      if (ctx.known.has(id)) {
        out.push({ sourceId: id, keep: true });
        continue;
      }
      if (fetched >= MAX_NEW_PER_RUN) continue; // resten nästa körning
      fetched++;
      const t = text(await request(url));
      const form = t.match(/Upplåtelseform ([A-ZÅÄÖa-zåäö]+)/)?.[1] ?? '';
      out.push({
        sourceId: id,
        url,
        title: c.address,
        address: c.address,
        area: c.area,
        city: c.city,
        lat: null,
        lng: null,
        kind: 'bostadsratt',
        rent: null,
        fee: num(t.match(/Avgift: ([\d  ]+) kr/)?.[1]),
        price: c.price ?? num(t.match(/Pris: ([\d  ]+) kr/)?.[1]),
        sqm: c.sqm,
        rooms: c.rooms,
        moveIn: t.match(/Tillträde:? ([^.]{3,40}?)(?: [A-ZÅÄÖ][a-zåäö]+:|$)/)?.[1] ?? null,
        howToApply: 'Till salu (mäklare: Bjurfors)',
        // Upplåtelseform styr om det räknas som bostadsrätt; äganderätt m.m. filtreras inte bort men märks.
        typeText: /bostadsrätt/i.test(form) ? '' : form,
        description: '',
        extra:
          [url.includes('nyproduktion.') && 'Nyproduktion – avgift står på mäklarens sida', c.soon && 'På förhand (snart till salu)']
            .filter(Boolean)
            .join(' · ') || null,
      });
    }
    return out;
  },
};
