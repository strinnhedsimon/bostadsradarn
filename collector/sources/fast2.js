// Gemensam läsare för Fast2/"marknad"-plattformen som Stångåstaden och
// Studentbostäder använder. Sidan "Sök ledigt" hämtar sina annonser som JSON från
// https://marknad.<bolag>.se/widgets/ – samma anrop gör vi.
import { request } from '../lib/http.js';

const num = (s) => {
  if (s == null) return null;
  const n = Number(String(s).replace(/[^\d,.-]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const strip = (html) =>
  (html ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function rooms(o) {
  const m = `${o.typOvergripande ?? ''} ${o.typ ?? ''}`.match(/(\d+(?:[.,]\d)?)\s*rum/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

function interest(o) {
  const info = (o.infoItems ?? []).map((i) => strip(i.value)).join(' ');
  const m = info.match(/intresseanmälts av (\d+) personer/i);
  const parts = [];
  if (m) parts.push(`${m[1]} intresseanmälda`);
  if (o.poang) parts.push(`lägsta av topp 5: ${strip(o.poang)}`);
  return parts.join(' · ') || null;
}

export function fast2Source({ id, name, marknadHost, siteBase, widget, kind, queueName }) {
  return {
    id,
    name,
    intervalMinutes: 15,
    async fetch() {
      const url = `https://${marknadHost}/widgets/?callback=cb&widgets%5B%5D=${encodeURIComponent(widget)}`;
      const text = await request(url);
      const body = text.slice(text.indexOf('(') + 1, text.lastIndexOf(')'));
      const data = JSON.parse(body).data?.[widget];
      if (!Array.isArray(data)) throw new Error('Oväntat svar: hittade ingen annonslista');
      return data.map((o) => {
        const classes = (o.cssClasses ?? []).map((c) => c.cssClass).join(' ');
        const firstCome = /direkt|snabb|ftk|forsttill|förstTill/i.test(classes);
        return {
          sourceId: o.objektNr ?? o.detaljUrl,
          url: new URL(o.detaljUrl, siteBase).href,
          title: `${o.typ ?? ''}, ${o.adress ?? ''}`.trim(),
          address: o.adress?.trim() ?? null,
          area: o.omrade ?? null,
          city: o.ort || 'Linköping',
          lat: null,
          lng: null,
          kind,
          rent: num(o.hyra),
          fee: null,
          price: null,
          sqm: num(o.yta),
          rooms: rooms(o),
          moveIn: o.inflyttningDatum ?? null,
          howToApply: firstCome ? `Först till kvarn (${queueName})` : `Kö: ${queueName} (köpoäng)`,
          typeText: o.typ ?? '',
          description: strip(o.fritext),
          extra: interest(o),
        };
      });
    },
  };
}
