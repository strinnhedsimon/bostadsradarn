// Cloudflare Worker: serverar API:t. Statiska filer (kartsidan) ligger i /public
// och serveras direkt av Cloudflare.
//
// Publikt:
//   GET  /api/listings          aktiva annonser (dubbletter ihopslagna)
//   GET  /api/status            källornas status + bortfiltrerade annonser
//   POST /api/watch             skapa/ersätt bevakning (skickar bekräftelsemejl)
//   GET  /bekrafta?token=…      aktivera bevakning
//   GET  /avregistrera?token=…  ta bort bevakning
// Kräver INGEST_TOKEN (används av insamlingen):
//   GET  /api/collector/state
//   POST /api/collector/ingest
//   GET  /api/collector/pending   bevakningar + annonser som ska mejlas
//   POST /api/collector/sent      markera annonser som skickade
import { matches, validCriteria, confirmMail, sendMail, NAME } from './mail.js';

const DAY = 86400000;
const PAUSE_AFTER_BLOCK = DAY; // pausa en blockerad källa ett dygn
const DISABLE_AFTER_BLOCKS = 3; // ... och stäng av den efter tre blockeringar i rad

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });

function authorized(req, env) {
  const h = req.headers.get('Authorization') ?? '';
  return env.INGEST_TOKEN && h === `Bearer ${env.INGEST_TOKEN}`;
}

async function batch(db, stmts, size = 50) {
  for (let i = 0; i < stmts.length; i += size) await db.batch(stmts.slice(i, i + size));
}

// ---------- publikt ----------

async function listings(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, source, dedup_key, url, title, address, area, city, lat, lng, approx_loc, kind,
            rent, fee, price, sqm, rooms, move_in, how_to_apply, extra, first_seen
       FROM listings WHERE active = 1 ORDER BY first_seen DESC`,
  ).all();
  const names = Object.fromEntries(
    (await env.DB.prepare('SELECT id, name FROM sources').all()).results.map((s) => [s.id, s.name]),
  );
  // Slå ihop dubbletter: första förekomsten blir huvudannons, övriga blir "finns även på".
  const groups = new Map();
  for (const r of results) {
    const item = { ...r, sourceName: names[r.source] ?? r.source };
    // Bara annonser från olika källor slås ihop: två likadana lägenheter i samma hus
    // hos samma hyresvärd är två olika lägenheter.
    const g = groups.get(r.dedup_key);
    if (!g) groups.set(r.dedup_key, { ...item, alsoOn: [] });
    else if (g.source !== r.source && !g.alsoOn.some((a) => a.source === item.sourceName)) {
      g.alsoOn.push({ source: item.sourceName, url: r.url, howToApply: r.how_to_apply });
    } else groups.set(r.id, { ...item, alsoOn: [] });
  }
  return json({ updated: Date.now(), listings: [...groups.values()] }, 200, { 'Cache-Control': 'public, max-age=60' });
}

async function status(env) {
  const sources = (await env.DB.prepare('SELECT * FROM sources ORDER BY name').all()).results;
  const rejected = (
    await env.DB.prepare('SELECT * FROM rejected ORDER BY seen_at DESC LIMIT 300').all()
  ).results;
  const counts = Object.fromEntries(
    (await env.DB.prepare('SELECT source, COUNT(*) n FROM listings WHERE active = 1 GROUP BY source').all()).results.map(
      (r) => [r.source, r.n],
    ),
  );
  return json({ now: Date.now(), sources: sources.map((s) => ({ ...s, active: counts[s.id] ?? 0 })), rejected });
}

// ---------- insamling ----------

async function collectorState(env) {
  const sources = {};
  for (const s of (await env.DB.prepare('SELECT * FROM sources').all()).results) {
    sources[s.id] = {
      lastRunAt: s.last_run_at,
      pausedUntil: s.paused_until,
      disabled: !!s.disabled,
      lastError: s.last_error,
    };
  }
  const geocache = {};
  for (const g of (await env.DB.prepare('SELECT query, lat, lng FROM geocache').all()).results) {
    geocache[g.query] = g.lat == null ? null : { lat: g.lat, lng: g.lng };
  }
  // Annonser vi redan känner till (aktiva eller bortfiltrerade), så att källor
  // som läser en sida per annons bara behöver hämta de nya.
  const known = {};
  const add = (src, id) => (known[src] ??= []).push(id);
  for (const r of (await env.DB.prepare('SELECT source, id FROM listings WHERE active = 1').all()).results) {
    add(r.source, r.id.slice(r.source.length + 1));
  }
  for (const r of (await env.DB.prepare('SELECT source, source_id FROM rejected').all()).results) add(r.source, r.source_id);
  const meta = Object.fromEntries((await env.DB.prepare('SELECT key, value FROM meta').all()).results.map((r) => [r.key, r.value]));
  return json({ sources, geocache, known, meta });
}

async function ingest(req, env) {
  const body = await req.json();
  const now = Date.now();
  const db = env.DB;
  const { source, name } = body;
  if (!source) return json({ error: 'source saknas' }, 400);

  await db
    .prepare('INSERT INTO sources (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name')
    .bind(source, name ?? source)
    .run();

  if (!body.ok) {
    if (body.blocked) {
      const row = await db.prepare('SELECT blocked_runs FROM sources WHERE id = ?').bind(source).first();
      const runs = (row?.blocked_runs ?? 0) + 1;
      await db
        .prepare(
          'UPDATE sources SET last_run_at = ?, last_error = ?, blocked_runs = ?, paused_until = ?, disabled = ? WHERE id = ?',
        )
        .bind(now, `Blockerad: ${body.error}`, runs, now + PAUSE_AFTER_BLOCK, runs >= DISABLE_AFTER_BLOCKS ? 1 : 0, source)
        .run();
    } else {
      await db.prepare('UPDATE sources SET last_run_at = ?, last_error = ? WHERE id = ?').bind(now, body.error, source).run();
    }
    return json({ ok: true });
  }

  // För att hålla oss långt under D1:s gratisgräns (100 000 skrivna rader/dygn)
  // skrivs bara annonser som är nya, har ändrats eller har försvunnit.
  const items = body.listings ?? [];
  const existing = new Map(
    (await db.prepare('SELECT id, sig, active FROM listings WHERE source = ?').bind(source).all()).results.map((r) => [r.id, r]),
  );
  let fresh = 0;
  const stmts = [];
  const incoming = new Set();
  for (const l of items) {
    const id = `${source}:${l.sourceId}`;
    if (incoming.has(id)) continue;
    incoming.add(id);
    if (l.keep) continue; // finns kvar hos källan, men hämtades inte om (oförändrad)
    const row = [
      l.dedupKey, l.url, l.title ?? null, l.address ?? null, l.area ?? null, l.city ?? null, l.lat ?? null, l.lng ?? null,
      l.approxLocation ? 1 : 0, l.kind, l.rent ?? null, l.fee ?? null, l.price ?? null, l.sqm ?? null, l.rooms ?? null,
      l.moveIn ?? null, l.howToApply ?? null, l.extra ?? null,
    ];
    // Länken räknas inte: Stångåstaden/Studentbostäder ger en ny krypterad länk vid
    // varje hämtning, och då skulle alla rader skrivas om varje kvart.
    const sig = signature(row.filter((_, i) => i !== 1));
    const prev = existing.get(id);
    if (prev && prev.sig === sig && prev.active) continue; // oförändrad
    if (!prev) fresh++;
    stmts.push(
      db
        .prepare(
          `INSERT INTO listings (id, source, dedup_key, url, title, address, area, city, lat, lng, approx_loc, kind,
              rent, fee, price, sqm, rooms, move_in, how_to_apply, extra, sig, first_seen, last_seen, active)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
           ON CONFLICT(id) DO UPDATE SET dedup_key=excluded.dedup_key, url=excluded.url, title=excluded.title,
              address=excluded.address, area=excluded.area, city=excluded.city,
              lat=COALESCE(excluded.lat, listings.lat), lng=COALESCE(excluded.lng, listings.lng),
              approx_loc=excluded.approx_loc, kind=excluded.kind, rent=excluded.rent, fee=excluded.fee,
              price=excluded.price, sqm=excluded.sqm, rooms=excluded.rooms, move_in=excluded.move_in,
              how_to_apply=excluded.how_to_apply, extra=excluded.extra, sig=excluded.sig,
              last_seen=excluded.last_seen, active=1`,
        )
        .bind(id, source, ...row, sig, now, now),
    );
  }
  // Annonser som inte längre finns hos källan markeras som inaktiva.
  let removed = 0;
  for (const [id, r] of existing) {
    if (r.active && !incoming.has(id)) {
      removed++;
      stmts.push(db.prepare('UPDATE listings SET active = 0, last_seen = ? WHERE id = ?').bind(now, id));
    }
  }
  for (const r of body.rejected ?? []) {
    stmts.push(
      db
        .prepare('INSERT OR IGNORE INTO rejected (source, source_id, url, title, reason, seen_at) VALUES (?,?,?,?,?,?)')
        .bind(source, String(r.sourceId), r.url ?? null, r.title ?? null, r.reason, now),
    );
  }
  for (const [k, v] of Object.entries(body.meta ?? {})) {
    stmts.push(db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').bind(k, String(v)));
  }
  for (const [q, g] of Object.entries(body.geocache ?? {})) {
    stmts.push(
      db.prepare('INSERT OR REPLACE INTO geocache (query, lat, lng) VALUES (?,?,?)').bind(q, g?.lat ?? null, g?.lng ?? null),
    );
  }
  stmts.push(
    db
      .prepare(
        'UPDATE sources SET last_run_at = ?, last_ok_at = ?, last_error = NULL, last_count = ?, blocked_runs = 0, paused_until = NULL, disabled = 0 WHERE id = ?',
      )
      .bind(now, now, items.length, source),
  );
  // Städning en gång per dygn räcker (runt midnatt UTC).
  if (new Date(now).getUTCHours() === 0 && new Date(now).getUTCMinutes() < 20) {
    stmts.push(db.prepare('DELETE FROM rejected WHERE seen_at < ?').bind(now - 30 * DAY));
    stmts.push(db.prepare('DELETE FROM listings WHERE active = 0 AND last_seen < ?').bind(now - 60 * DAY));
  }
  await batch(db, stmts);
  return json({ ok: true, new: fresh, removed, written: stmts.length });
}

// Kort signatur av en annons, så att oförändrade annonser inte skrivs om.
function signature(values) {
  let h = 2166136261;
  for (const ch of JSON.stringify(values)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// ---------- bevakningar ----------

const site = (env, req) => (env.SITE_URL && !env.SITE_URL.includes('localhost') ? env.SITE_URL : new URL(req.url).origin).replace(/\/$/, '');
const token = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');

async function activeListings(env) {
  const names = Object.fromEntries(
    (await env.DB.prepare('SELECT id, name FROM sources').all()).results.map((s) => [s.id, s.name]),
  );
  const { results } = await env.DB.prepare(
    `SELECT dedup_key, source, url, title, address, area, city, lat, lng, kind, rent, fee, price, sqm, rooms,
            move_in, how_to_apply, extra, MIN(first_seen) AS first_seen
       FROM listings WHERE active = 1 GROUP BY dedup_key ORDER BY first_seen`,
  ).all();
  return results.map((r) => ({ ...r, sourceName: names[r.source] ?? r.source }));
}

async function createWatch(req, env) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return json({ error: 'ogiltig mejladress' }, 400);
  const mode = body?.mode === 'daily' ? 'daily' : 'instant';
  const criteria = validCriteria(body?.criteria);
  if (!criteria) return json({ error: 'ogiltiga kriterier' }, 400);

  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) n FROM watches WHERE created_at > ?').bind(now - 3600000).first();
  if (recent.n > 30) return json({ error: 'för många bevakningar just nu' }, 429);
  const prev = await env.DB.prepare('SELECT created_at FROM watches WHERE email = ?').bind(email).first();
  if (prev && now - prev.created_at < 30000) return json({ error: 'vänta en halv minut och försök igen' }, 429);

  const t = token();
  // En bevakning per mejladress: en ny ersätter den gamla och måste bekräftas igen.
  await env.DB.prepare(
    `INSERT INTO watches (email, token, confirmed, criteria, mode, created_at) VALUES (?,?,0,?,?,?)
     ON CONFLICT(email) DO UPDATE SET token=excluded.token, confirmed=0, criteria=excluded.criteria,
       mode=excluded.mode, created_at=excluded.created_at, last_digest=NULL`,
  ).bind(email, t, JSON.stringify(criteria), mode, now).run();
  await sendMail(env, email, confirmMail({ site: site(env, req), token: t, criteria, mode }));
  return json({ ok: true });
}

function page(title, text, env, req) {
  const home = site(env, req);
  return new Response(
    `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} – ${NAME}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css"></head>
<body class="note-page"><main class="note"><p class="note-brand">${NAME}</p><h1>${title}</h1><p>${text}</p>
<a class="btn" href="${home}/">Till kartan</a></main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

async function confirm(req, env) {
  const t = new URL(req.url).searchParams.get('token') ?? '';
  const w = await env.DB.prepare('SELECT * FROM watches WHERE token = ?').bind(t).first();
  if (!w) return page('Länken fungerar inte', 'Bevakningen finns inte längre, eller så har den ersatts av en nyare. Starta en ny bevakning från kartan.', env, req);
  if (!w.confirmed) {
    // Lägenheter som redan ligger ute räknas som "sedda", så att du bara får nya.
    const c = JSON.parse(w.criteria);
    const now = Date.now();
    const stmts = [env.DB.prepare('UPDATE watches SET confirmed = 1, last_digest = ? WHERE email = ?').bind(now, w.email)];
    for (const l of await activeListings(env)) {
      if (matches(l, c)) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO sent (email, dedup_key, sent_at) VALUES (?,?,?)').bind(w.email, l.dedup_key, now));
    }
    await batch(env.DB, stmts);
  }
  const how = w.mode === 'daily' ? 'en sammanfattning varje morgon' : 'ett mejl när en ny lägenhet dyker upp';
  return page('Bevakningen är igång', `Du får ${how} som matchar området och filtren du valde. Varje mejl har en länk för att avsluta.`, env, req);
}

async function unsubscribe(req, env) {
  const t = new URL(req.url).searchParams.get('token') ?? '';
  const w = await env.DB.prepare('SELECT email FROM watches WHERE token = ?').bind(t).first();
  if (w) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM watches WHERE email = ?').bind(w.email),
      env.DB.prepare('DELETE FROM sent WHERE email = ?').bind(w.email),
    ]);
  }
  return page('Bevakningen är avslutad', 'Vi har tagit bort din mejladress och bevakningen. Du får inga fler mejl från oss.', env, req);
}

async function pending(env) {
  const all = await activeListings(env);
  const watches = (await env.DB.prepare('SELECT * FROM watches WHERE confirmed = 1').all()).results;
  const dayAgo = Date.now() - DAY;
  const out = [];
  for (const w of watches) {
    const c = JSON.parse(w.criteria);
    const sent = new Set(
      (await env.DB.prepare('SELECT dedup_key FROM sent WHERE email = ?').bind(w.email).all()).results.map((r) => r.dedup_key),
    );
    const sentToday = await env.DB.prepare('SELECT COUNT(*) n FROM sent WHERE email = ? AND sent_at > ?').bind(w.email, dayAgo).first();
    const listings = all.filter((l) => !sent.has(l.dedup_key) && matches(l, c));
    out.push({ email: w.email, token: w.token, mode: w.mode, lastDigest: w.last_digest, sentToday: sentToday.n, listings });
  }
  return json({ site: env.SITE_URL, watches: out });
}

async function markSent(req, env) {
  const { email, keys = [], digest } = await req.json();
  const now = Date.now();
  const stmts = keys.map((k) => env.DB.prepare('INSERT OR IGNORE INTO sent (email, dedup_key, sent_at) VALUES (?,?,?)').bind(email, k, now));
  if (digest) stmts.push(env.DB.prepare('UPDATE watches SET last_digest = ? WHERE email = ?').bind(now, email));
  await batch(env.DB, stmts);
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/api/listings' && req.method === 'GET') return await listings(env);
      if (p === '/api/status' && req.method === 'GET') return await status(env);
      if (p === '/api/watch' && req.method === 'POST') return await createWatch(req, env);
      if (p === '/bekrafta') return await confirm(req, env);
      if (p === '/avregistrera') return await unsubscribe(req, env);
      if (p.startsWith('/api/collector/')) {
        if (!authorized(req, env)) return json({ error: 'obehörig' }, 401);
        if (p === '/api/collector/state') return await collectorState(env);
        if (p === '/api/collector/ingest' && req.method === 'POST') return await ingest(req, env);
        if (p === '/api/collector/pending') return await pending(env);
        if (p === '/api/collector/sent' && req.method === 'POST') return await markSent(req, env);
      }
      if (p.startsWith('/api/')) return json({ error: 'finns inte' }, 404);
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return json({ error: 'serverfel', detail: String(e.message ?? e) }, 500);
    }
  },
};
