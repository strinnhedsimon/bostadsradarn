// Avgör om en annons är en hel lägenhet med eget kök/kokvrå och egen ingång.
// Returnerar null om den godkänns, annars en kort orsak (som loggas).

// Ord som bara kontrolleras i typ/rubrik (i beskrivningen kan t.ex. "garage"
// stå som en bonus till en vanlig lägenhet).
const TITLE_RULES = [
  [/korridor/i, 'korridorsrum'],
  [/\b(bilplats|parkering|p-plats|garage|carport|mc-plats)\b/i, 'parkeringsplats'],
  [/\b(förråd|lager)\b/i, 'förråd'],
  [/\b(lokal|kontor|butik|verkstad|kontorsrum)\b/i, 'lokal'],
  [/^\s*rum\s*$|\b(möblerat rum|studentrum|enkelrum|delat rum)\b/i, 'rum, inte lägenhet'],
];

// Ord som kontrolleras i både rubrik och beskrivning.
const TEXT_RULES = [
  [/\binneboende\b/i, 'inneboende'],
  [/\bkorridors?rum\b/i, 'korridorsrum'],
  [/\brum i (en )?(villa|hus|radhus|lägenhet|delad|kollektiv|parhus|bostad)\b/i, 'rum i delad bostad'],
  [/\bdelas med\b|\bdelad lägenhet\b|\bdela (lägenhet|boende|kök|badrum)\b/i, 'delat boende'],
  [/\b(delat|gemensamt) (kök|badrum)\b/i, 'delat kök/badrum'],
  [/\bkollektiv(boende|et)?\b/i, 'kollektiv'],
  [/\bco-?living\b/i, 'co-living'],
  [/\bshared? (a |the )?(kitchen|bathroom|apartment|flat)\b|\b(room in a|lodger)\b/i, 'delat boende (engelsk text)'],
];

export function rejectReason(l) {
  const title = `${l.typeText ?? ''} ${l.title ?? ''}`;
  for (const [re, why] of TITLE_RULES) {
    const m = title.match(re);
    if (m) return `${why} (i rubriken: "${m[0].trim()}")`;
  }
  const text = `${title} ${l.description ?? ''}`;
  for (const [re, why] of TEXT_RULES) {
    const m = text.match(re);
    if (m) return `${why} (nyckelord: "${m[0]}")`;
  }
  if (l.rooms != null && l.rooms < 1) return 'saknar rum';
  if (l.sqm != null && l.sqm < 12) return `för liten (${l.sqm} kvm)`;
  return null;
}
