// Heimstaden: söksidan har alla lediga objekt i Sverige inbäddade som JSON
// (window.hose_objects_data). Sidan är stor, så den hämtas bara en gång i timmen.
import { request } from '../lib/http.js';

const PAGE = 'https://heimstaden.com/se/sok-lagenhet/?object_type=apartments';
const num = (s) => Number(String(s ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || null;
const decode = (s) =>
  String(s ?? '')
    .replace(/&([a-z]+);/gi, (m, e) => ({ aring: 'å', auml: 'ä', ouml: 'ö', Aring: 'Å', Auml: 'Ä', Ouml: 'Ö', ndash: '–', amp: '&', nbsp: ' ' })[e] ?? m);

// Plocka ut ett komplett JSON-objekt som börjar vid index i (räknar klamrar, hoppar över strängar).
function balancedJson(text, i) {
  let depth = 0;
  let inStr = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (inStr) {
      if (c === '\\') j++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(i, j + 1);
  }
  throw new Error('Annonsdatan tog slut oväntat');
}

export default {
  id: 'heimstaden',
  name: 'Heimstaden',
  intervalMinutes: 60,
  async fetch() {
    const html = await request(PAGE);
    const start = html.indexOf('window.hose_objects_data = ');
    if (start < 0) throw new Error('Hittade ingen annonsdata (sidan kan ha ändrats)');
    const { objects } = JSON.parse(balancedJson(html, start + 'window.hose_objects_data = '.length));
    return objects
      .filter((o) => /link[öo]ping/i.test(o.city ?? '') && o.hose_main_type === 'living')
      .map((o) => ({
        sourceId: o.rental_object_id,
        url: o.permalink,
        title: o.street_address?.trim(),
        address: o.street_address?.trim(),
        area: (o.area_name ?? '').replace(/^Linköping - /, '') || null,
        city: 'Linköping',
        lat: num(o.latitude) ? Number(o.latitude) : null,
        lng: num(o.longitude) ? Number(o.longitude) : null,
        kind: o.show_student_badge ? 'student' : 'hyresratt',
        rent: num(o.rental_cost),
        fee: null,
        price: null,
        sqm: o.size_main ?? null,
        rooms: num(o.rooms_value),
        moveIn: o.available_from_date_text ?? null,
        howToApply: 'Kö: Heimstaden (registreringsdatum)',
        typeText: o.rooms ?? '',
        description: decode(o.short_description),
        extra: null,
      }));
  },
};
