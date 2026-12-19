// Samtrygg (andrahand). robots.txt förbjuder sökfunktionen men pekar ut
// annonssidorna och sitemapen som rätt ingång. Vi läser sitemapen, plockar ut
// annonser i Linköpings kommun och hämtar bara annonssidor vi inte sett förut.
import { request } from '../lib/http.js';

const SITEMAP = 'https://www.samtrygg.se/sitemaps/listings.xml';
// Orter i Linköpings kommun, så som de skrivs i Samtryggs adresser.
const PLACES = ['linkoping', 'malmslatt', 'ljungsbro', 'linghem', 'sturefors', 'vikingstad', 'skeda-udde', 'brokind', 'bankekind', 'vreta-kloster', 'nykil', 'ulrika', 'kisa-nej'];
const MAX_NEW_PER_RUN = 15;

const decode = (s) =>
  String(s ?? '')
    .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');
const text = (s) => decode(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const num = (s) => Number(String(s ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || null;

function parseObject(html, url, id) {
  const t = text(html);
  const lat = Number(html.match(/place:location:latitude" content="([\d.]+)"/)?.[1]) || null;
  const lng = Number(html.match(/place:location:longitude" content="([\d.]+)"/)?.[1]) || null;
  const title = decode(html.match(/<title>([^<|]+)/)?.[1] ?? '').trim();
  const addressLine = t.match(/([A-ZÅÄÖ][^·]{2,60}?), (\d{3} ?\d{2}) ([A-ZÅÄÖ][a-zåäö -]+?) ·/);
  const rent = num(t.match(/([\d ]+) kr \/mån/)?.[1]);
  const sqm = num(t.match(/Storlek (\d+(?:[.,]\d+)?) m²/)?.[1]);
  const rooms = num(t.match(/Rum (\d+)/)?.[1]);
  const from = t.match(/Från (\d{1,2} [a-zåäö]+\.? \d{4})/)?.[1];
  const to = t.match(/Till (\d{1,2} [a-zåäö]+\.? \d{4}|Tillsvidare)/)?.[1];
  const form = t.match(/Boendeform ([A-ZÅÄÖa-zåäö]+)/)?.[1];
  const about = t.match(/Om bostaden (.{0,1200})/)?.[1] ?? '';
  return {
    sourceId: id,
    url,
    title: addressLine?.[1] ?? title,
    address: addressLine?.[1] ?? title.split(',')[0],
    area: null,
    city: addressLine?.[3] ?? 'Linköping',
    lat,
    lng,
    kind: 'hyresratt',
    rent,
    fee: null,
    price: null,
    sqm,
    rooms,
    moveIn: from ?? null,
    howToApply: 'Andrahand via Samtrygg',
    typeText: form ?? '',
    description: about,
    extra: to ? `Uthyrs till ${to.toLowerCase() === 'tillsvidare' ? 'tillsvidare' : to}` : null,
  };
}

export default {
  id: 'samtrygg',
  name: 'Samtrygg',
  intervalMinutes: 30,
  async fetch(ctx) {
    const xml = await request(SITEMAP);
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => m[1])
      .filter((u) => PLACES.some((p) => u.includes(`/ostergotland/${p}/`)));
    const out = [];
    let fetched = 0;
    for (const url of urls) {
      const id = url.match(/\/object\/([a-z0-9]+)\//)?.[1];
      if (!id) continue;
      if (ctx.known.has(id)) {
        out.push({ sourceId: id, keep: true });
        continue;
      }
      if (fetched >= MAX_NEW_PER_RUN) continue; // resten tas nästa körning
      fetched++;
      out.push(parseObject(await request(url), url, id));
    }
    return out;
  },
};
