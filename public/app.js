// Bostadsradarn – kartsidan. Hämtar alla aktiva annonser en gång och filtrerar i webbläsaren.

const DEFAULT = { lat: 58.4108, lng: 15.6214, radiusKm: 3 }; // Stora torget
const STORE = 'bostadsradarn:v1';
const $ = (s) => document.querySelector(s);
const nf = new Intl.NumberFormat('sv-SE');
const desktop = matchMedia('(min-width: 1024px)');

// ---------- tillstånd ----------

const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
const state = {
  lat: saved.lat ?? DEFAULT.lat,
  lng: saved.lng ?? DEFAULT.lng,
  radiusKm: saved.radiusKm ?? DEFAULT.radiusKm,
  filters: saved.filters ?? {},
  kinds: saved.kinds ?? ['hyresratt', 'student', 'bostadsratt'],
  sort: ['distance', 'newest', 'cost', 'oldest'].includes(saved.sort) ? saved.sort : 'distance',
  seen: new Set(saved.seen ?? []),
  firstVisit: saved.firstVisit ?? Date.now(),
  // "Ny" = tillkommen sedan förra besöket (och inte klickad på än).
  prevVisit: saved.lastVisit ?? saved.firstVisit ?? Date.now(),
  email: saved.email ?? '',
};
let listings = [];
let activeId = null;
const markers = new Map();

function persist() {
  localStorage.setItem(
    STORE,
    JSON.stringify({
      lat: state.lat,
      lng: state.lng,
      radiusKm: state.radiusKm,
      filters: state.filters,
      kinds: state.kinds,
      sort: state.sort,
      seen: [...state.seen].slice(-3000),
      firstVisit: state.firstVisit,
      lastVisit: state.lastVisit ?? saved.lastVisit,
      email: state.email,
    }),
  );
}

// ---------- hjälpfunktioner ----------

function km(aLat, aLng, bLat, bLng) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function method(l) {
  const t = (l.how_to_apply || '').toLowerCase();
  if (l.kind === 'bostadsratt' || t.includes('till salu')) return 'sale';
  if (t.includes('först till kvarn') || t.includes('intresseanmälan')) return 'first';
  if (t.includes('lott')) return 'lottery';
  if (t.includes('andrahand')) return 'sublet';
  return 'queue';
}

const cost = (l) => (l.kind === 'bostadsratt' ? l.fee : l.rent);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const kr = (n) => (n == null ? '–' : nf.format(Math.round(n)));
const kindName = { hyresratt: 'Hyresrätt', student: 'Studentbostad', bostadsratt: 'Bostadsrätt' };

function moveIn(v) {
  if (!v) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T12:00') : null;
  if (!d || isNaN(d)) return v;
  if (d <= new Date()) return 'Omgående';
  return d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

function pinLabel(l) {
  if (l.kind === 'bostadsratt' && l.price) return `${(l.price / 1e6).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} M`;
  const c = cost(l);
  return c ? (c / 1000).toLocaleString('sv-SE', { maximumFractionDigits: 1 }) : '?';
}

const isNew = (l) => l.first_seen > state.prevVisit && !state.seen.has(l.id);

// Hur länge annonsen legat ute: räknat från första gången Bostadsradarn såg den.
const DAY = 86400000;
const daysOut = (l) => Math.max(0, Math.floor((Date.now() - l.first_seen) / DAY));
function age(l) {
  const d = daysOut(l);
  const text = d === 0 ? 'Ny idag' : d === 1 ? 'Ute 1 dag' : `Ute ${d} dagar`;
  const fc = d <= 3 ? 'var(--m-first)' : d <= 14 ? 'var(--m-sublet)' : 'var(--ink-3)';
  const w = Math.max(8, 100 - d * 3);
  return `<span class="age${d === 0 ? ' fresh' : ''}" title="Först sedd ${new Date(l.first_seen).toLocaleDateString('sv-SE')}">${text}<span class="bar" aria-hidden="true" style="--fc:${fc};--w:${w}%"><i></i></span></span>`;
}
const mColor = (l) => `var(--m-${method(l)})`;

// Inflyttning som 'ÅÅÅÅ-MM-DD'. "Omgående" och passerade datum räknas som idag.
// Klarar ISO-datum och svensk text som "1 mars, 2027" eller "19 dec. 2026".
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
function moveInDate(v, today = new Date().toISOString().slice(0, 10)) {
  if (!v) return null;
  const s = String(v).trim().toLowerCase();
  let d = null;
  if (/omgående|snarast|direkt/.test(s)) d = today;
  else if (/^\d{4}-\d{2}-\d{2}/.test(s)) d = s.slice(0, 10);
  else {
    const m = /(\d{1,2})\s+([a-zåäö]+)\.?,?\s+(\d{4})/.exec(s);
    const mi = m ? MONTHS.indexOf(m[2].slice(0, 3)) : -1;
    if (mi >= 0) d = `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return d && d < today ? today : d;
}

// ---------- filter ----------

function passes(l) {
  const f = state.filters;
  if (!state.kinds.includes(l.kind)) return false;
  const c = cost(l);
  if (f.minCost && (c == null || c < f.minCost)) return false;
  if (f.maxCost && (c == null || c > f.maxCost)) return false;
  if (f.maxPrice && l.kind === 'bostadsratt' && (l.price == null || l.price > f.maxPrice)) return false;
  if (f.minSqm && (l.sqm == null || l.sqm < f.minSqm)) return false;
  if (f.maxSqm && (l.sqm == null || l.sqm > f.maxSqm)) return false;
  if (f.minRooms && (l.rooms == null || l.rooms < f.minRooms)) return false;
  if (f.maxRooms && (l.rooms == null || l.rooms > f.maxRooms)) return false;
  if (f.moveFrom || f.moveTo) {
    const d = moveInDate(l.move_in);
    if (!d) return f.moveNoDate !== false;
    if (f.moveFrom && d < f.moveFrom) return false;
    if (f.moveTo && d > f.moveTo) return false;
  }
  return true;
}

function visible() {
  const out = [];
  for (const l of listings) {
    if (l.lat == null) continue;
    l._km = km(state.lat, state.lng, l.lat, l.lng);
    l._in = l._km <= state.radiusKm && passes(l);
    if (l._in) out.push(l);
  }
  const by = {
    distance: (a, b) => a._km - b._km,
    newest: (a, b) => b.first_seen - a.first_seen,
    oldest: (a, b) => a.first_seen - b.first_seen,
    cost: (a, b) => (cost(a) ?? 1e9) - (cost(b) ?? 1e9),
    sqm: (a, b) => (b.sqm ?? 0) - (a.sqm ?? 0),
  }[state.sort];
  return out.sort(by);
}

// ---------- karta ----------

const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([state.lat, state.lng], 12);
L.control.zoom({ position: 'topright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);

const circle = L.circle([state.lat, state.lng], {
  radius: state.radiusKm * 1000,
  color: '#a8257e',
  weight: 2.5,
  fill: false,
  interactive: false,
}).addTo(map);
const centerPin = L.marker([state.lat, state.lng], {
  icon: L.divIcon({ className: 'center-pin', html: '<span></span>', iconSize: [0, 0] }),
  keyboard: false,
  interactive: false,
  zIndexOffset: 2000,
}).addTo(map);
const pinLayer = L.layerGroup().addTo(map);
map.on('zoomend', () => drawPins(lastShown));

map.on('click', (e) => {
  state.lat = e.latlng.lat;
  state.lng = e.latlng.lng;
  moveCircle();
  render();
  persist();
});

function moveCircle() {
  circle.setLatLng([state.lat, state.lng]).setRadius(state.radiusKm * 1000);
  centerPin.setLatLng([state.lat, state.lng]);
}

// De första korten i listan (i vald sortering) får en numrerad ring på kartan,
// samma nummer som på kortet. Antalet beror på zoom; resten visas som prickar.
const maxLabels = () => (map.getZoom() < 13 ? 12 : map.getZoom() < 15 ? 30 : 99);

let lastShown = [];

// Välj vilka nålar som får belopp: de första i listan, men bara de som inte
// skulle täcka en annan etikett eller mittpunkten på kartan.
function pickLabels(shown) {
  const taken = [];
  const out = new Set();
  const limit = maxLabels();
  for (const l of shown) {
    if (out.size >= limit) break;
    const p = map.latLngToContainerPoint([l.lat, l.lng]);
    if (taken.some((q) => Math.abs(q.x - p.x) < 30 && Math.abs(q.y - p.y) < 30)) continue;
    taken.push(p);
    out.add(l.id);
  }
  return out;
}

function drawPins(shown) {
  lastShown = shown;
  pinLayer.clearLayers();
  markers.clear();
  const labels = pickLabels(shown);
  shown.forEach((l, i) => {
    const labelled = labels.has(l.id);
    const m = L.marker([l.lat, l.lng], {
      zIndexOffset: l.id === activeId ? 1000 : labelled ? 500 - i : 0,
      icon: L.divIcon({
        className: `pin${labelled ? ' num' : ''}${l.id === activeId ? ' is-active' : ''}`,
        html: `<b style="--c:${mColor(l)}">${labelled ? i + 1 : ''}</b>`,
        iconSize: [0, 0],
      }),
      title: `${i + 1}. ${l.address ?? l.title}, ${pinLabel(l)}`,
      riseOnHover: true,
    });
    m.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      select(l.id, { scrollList: true });
    });
    m.addTo(pinLayer);
    markers.set(l.id, m);
  });
}

// ---------- lista ----------

const extIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3v10h10v-3M9 2h5v5M14 2 7 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function card(l, i) {
  const sale = l.kind === 'bostadsratt';
  const big = sale ? l.price : cost(l);
  const price = big != null
    ? `${kr(big)}<small>${sale ? `kr${l.fee != null ? ` · avgift ${kr(l.fee)} kr/mån` : ''}` : 'kr/mån'}</small>`
    : `<span class="none">${sale ? 'Pris ej satt' : 'Hyra saknas'}</span>`;
  const meta = [
    l.rooms != null ? `${String(l.rooms).replace('.', ',')} rum` : '',
    l.sqm != null ? `${String(Math.round(l.sqm * 10) / 10).replace('.', ',')} kvm` : '',
    kindName[l.kind],
    moveIn(l.move_in) ? `inflytt ${esc(moveIn(l.move_in))}` : '',
    `${l._km.toLocaleString('sv-SE', { maximumFractionDigits: 1 })}\u00a0km bort`,
  ].filter(Boolean).join(' · ');
  const also = l.alsoOn?.length
    ? `<p>Finns även hos ${l.alsoOn.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.source)}</a>`).join(', ')}</p>`
    : '';
  const place = [l.area, l.city].filter(Boolean).join(', ');
  const on = l.id === activeId;
  return `<li class="card${on ? ' is-active' : ''}" data-key="${esc(l.id)}" style="--c:${mColor(l)};animation-delay:${Math.min(i, 12) * 30}ms">
    <span class="card-n" aria-hidden="true">${i + 1}</span>
    <div class="price">${price}</div>
    <h3 class="addr">${esc(l.address ?? l.title)}</h3>
    <div class="meta">${meta}</div>
    <div class="row"><span class="how"><span>${esc(l.how_to_apply || 'Okänt sätt att söka')}</span></span>${isNew(l) ? '<span class="new">Ny</span>' : ''}${age(l)}</div>
    <div class="card-more">
      ${place || l.approx_loc ? `<p>${esc(place)}${l.approx_loc ? `${place ? ' · ' : ''}ungefärlig plats på kartan` : ''}</p>` : ''}
      ${l.extra ? `<p>${esc(l.extra)}</p>` : ''}
      ${also}
    </div>
    <div class="card-foot"><span>${esc(l.sourceName)}</span><a href="${esc(l.url)}" target="_blank" rel="noopener">Till annonsen ${extIcon}</a></div>
  </li>`;
}

function render() {
  const shown = visible();
  $('#cards').innerHTML = shown.length
    ? shown.map(card).join('')
    : `<li class="empty"><strong>Inga lägenheter här just nu</strong>Prova att öka radien, flytta punkten eller lätta på filtren.</li>`;
  const fresh = shown.filter(isNew).length;
  $('#list-count').textContent = `${nf.format(shown.length)} lediga ${shown.length === 1 ? 'lägenhet' : 'lägenheter'}`;
  $('#list-sub').textContent = `Inom ${state.radiusKm.toLocaleString('sv-SE')}\u00a0km · ${fresh ? `${fresh} nya sedan förra besöket` : 'uppdateras var 15:e minut'}`;
  document.querySelector('[data-count]').textContent = shown.length;
  drawPins(shown);
  watchSummary();
}

function select(key, { scrollList = false, pan = false } = {}) {
  activeId = key;
  state.seen.add(key);
  persist();
  document.querySelectorAll('.card').forEach((li) => {
    const on = li.dataset.key === key;
    li.classList.toggle('is-active', on);
    if (on) li.querySelector('.new')?.remove();
  });
  markers.forEach((m, k) => {
    const el = m.getElement();
    if (!el) return;
    el.classList.toggle('is-active', k === key);
    m.setZIndexOffset(k === key ? 1000 : m.options.zIndexOffset === 1000 ? 0 : m.options.zIndexOffset);
  });
  if (scrollList) {
    if (!desktop.matches) showTab('list');
    document.querySelector(`.card[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (pan) {
    const m = markers.get(key);
    // Saknar annonsen nummer på kartan (för trångt) zoomar vi in så att den syns.
    if (m && !m.getElement()?.classList.contains('num')) map.setView(m.getLatLng(), Math.max(map.getZoom(), 16));
    else if (m && !map.getBounds().pad(-0.1).contains(m.getLatLng())) map.panTo(m.getLatLng());
  }
}

$('#cards').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-key]');
  if (!li || e.target.closest('a')) return;
  select(li.dataset.key, { pan: true });
  if (!desktop.matches) $('#map').scrollIntoView({ behavior: 'smooth' });
});
$('#cards').addEventListener('mouseover', (e) => {
  const li = e.target.closest('li[data-key]');
  if (!li) return;
  markers.forEach((m, k) => m.getElement()?.classList.toggle('is-active', k === li.dataset.key || k === activeId));
});

// ---------- kontroller ----------

const fields = ['minCost', 'maxCost', 'maxPrice', 'minSqm', 'maxSqm', 'minRooms', 'maxRooms'];

function syncControls() {
  $('#radius').value = state.radiusKm;
  $('#radius-out').textContent = `${state.radiusKm.toLocaleString('sv-SE')}\u00a0km`;
  for (const f of fields) $(`#${f}`).value = state.filters[f] ?? '';
  $('#moveFrom').value = state.filters.moveFrom ?? '';
  $('#moveTo').value = state.filters.moveTo ?? '';
  $('#moveNoDate').checked = state.filters.moveNoDate !== false;
  document.querySelectorAll('input[name="kind"]').forEach((c) => (c.checked = state.kinds.includes(c.value)));
  document.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-checked', b.dataset.sort === state.sort));
  $('#email').value = state.email;
}

$('#radius').addEventListener('input', (e) => {
  state.radiusKm = Number(e.target.value);
  $('#radius-out').textContent = `${state.radiusKm.toLocaleString('sv-SE')}\u00a0km`;
  moveCircle();
  render();
});
$('#radius').addEventListener('change', () => {
  map.fitBounds(circle.getBounds(), { padding: [20, 20] });
  persist();
});
for (const f of fields) {
  $(`#${f}`).addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (e.target.value === '' || !(v > 0)) delete state.filters[f];
    else state.filters[f] = v;
    render();
    persist();
  });
}
for (const f of ['moveFrom', 'moveTo']) {
  $(`#${f}`).addEventListener('change', (e) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) state.filters[f] = e.target.value;
    else delete state.filters[f];
    render();
    persist();
  });
}
$('#moveNoDate').addEventListener('change', (e) => {
  if (e.target.checked) delete state.filters.moveNoDate;
  else state.filters.moveNoDate = false;
  render();
  persist();
});
document.querySelectorAll('input[name="kind"]').forEach((c) =>
  c.addEventListener('change', () => {
    state.kinds = [...document.querySelectorAll('input[name="kind"]:checked')].map((x) => x.value);
    render();
    persist();
  }),
);
document.querySelectorAll('[data-sort]').forEach((b) =>
  b.addEventListener('click', () => {
    state.sort = b.dataset.sort;
    syncControls();
    render();
    persist();
  }),
);
$('#reset').addEventListener('click', () => {
  state.filters = {};
  state.kinds = ['hyresratt', 'student', 'bostadsratt'];
  syncControls();
  render();
  persist();
});

// ---------- flikar (bara mobil; på dator syns filter och lista samtidigt) ----------

let mobileTab = 'list';
function showTab(name) {
  mobileTab = name;
  for (const t of ['list', 'filter']) {
    const on = t === name;
    $(`#tab-${t}`).setAttribute('aria-selected', on);
    $(`#panel-${t}`).hidden = desktop.matches ? false : !on;
  }
}
document.querySelectorAll('.tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => showTab(b.id.slice(4))));
desktop.addEventListener('change', () => showTab(mobileTab));

// ---------- bevakningsdialog ----------

const dialog = $('#watch-dialog');
document.querySelectorAll('[data-open-watch]').forEach((b) =>
  b.addEventListener('click', () => {
    watchSummary();
    $('#watch-msg').textContent = '';
    dialog.showModal();
    if (!state.email) $('#email').focus();
  }),
);
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});

// ---------- bevakning ----------

function criteria() {
  return {
    lat: Math.round(state.lat * 1e5) / 1e5,
    lng: Math.round(state.lng * 1e5) / 1e5,
    radiusKm: state.radiusKm,
    kinds: state.kinds,
    ...state.filters,
  };
}

function watchSummary() {
  const f = state.filters;
  const parts = [`${state.radiusKm.toLocaleString('sv-SE')}\u00a0km runt vald punkt`];
  parts.push(state.kinds.length === 3 ? 'alla typer' : state.kinds.map((k) => kindName[k].toLowerCase()).join(', ') || 'ingen typ vald');
  if (f.minCost || f.maxCost) parts.push(`${f.minCost ? kr(f.minCost) : '0'}–${f.maxCost ? kr(f.maxCost) : '∞'} kr/mån`);
  if (f.maxPrice) parts.push(`pris högst ${kr(f.maxPrice)} kr`);
  if (f.minSqm || f.maxSqm) parts.push(`${f.minSqm ?? 0}–${f.maxSqm ?? '∞'} kvm`);
  if (f.minRooms || f.maxRooms) parts.push(`${f.minRooms ?? 1}–${f.maxRooms ?? '∞'} rum`);
  if (f.moveFrom || f.moveTo) {
    const day = (d) => new Date(d + 'T12:00').toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });
    parts.push((f.moveFrom && f.moveTo ? `inflytt ${day(f.moveFrom)}–${day(f.moveTo)}` : f.moveFrom ? `inflytt tidigast ${day(f.moveFrom)}` : `inflytt senast ${day(f.moveTo)}`) + (f.moveNoDate === false ? '' : ' (eller okänt datum)'));
  }
  $('#watch-summary').textContent = `Bevakar: ${parts.join(' · ')}.`;
}

$('#watch-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#email');
  const msg = $('#watch-msg');
  msg.className = 'form-msg';
  if (!email.checkValidity() || !email.value.trim()) {
    email.setAttribute('aria-invalid', 'true');
    msg.className = 'form-msg err';
    msg.textContent = 'Skriv in en giltig mejladress, till exempel namn@exempel.se.';
    email.focus();
    return;
  }
  if (!state.kinds.length) {
    msg.className = 'form-msg err';
    msg.textContent = 'Välj minst en typ i filtren innan du startar bevakningen.';
    return;
  }
  email.removeAttribute('aria-invalid');
  state.email = email.value.trim();
  persist();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  msg.textContent = 'Skickar…';
  try {
    const res = await fetch('/api/watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: state.email, mode: e.target.mode.value, criteria: criteria() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Servern svarade ${res.status}`);
    msg.textContent = `Klart! Vi har skickat en bekräftelselänk till ${state.email}. Bevakningen startar när du klickat på den.`;
  } catch (err) {
    msg.className = 'form-msg err';
    msg.textContent = `Det gick inte att spara bevakningen: ${err.message}. Försök igen om en stund.`;
  } finally {
    btn.disabled = false;
  }
});

// ---------- start ----------

async function load() {
  try {
    const res = await fetch('/api/listings');
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    listings = data.listings;
    const first = !loaded;
    loaded = true;
    if (first) {
      // Kort-animationen spelas bara när sidan öppnas, inte vid varje filterändring.
      $('#cards').classList.add('is-intro');
      setTimeout(() => $('#cards').classList.remove('is-intro'), 800);
      map.fitBounds(circle.getBounds(), { padding: [20, 20] });
    }
    $('#updated').textContent = `Uppdaterad ${new Date(data.updated).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`;
    render();
  } catch {
    $('#list-count').textContent = 'Kunde inte hämta lägenheterna.';
    $('#cards').innerHTML = '<li class="empty"><strong>Något gick fel</strong>Ladda om sidan om en liten stund.</li>';
  }
}

let loaded = false;
addEventListener('pagehide', () => {
  state.lastVisit = Date.now();
  persist();
});
if (!saved.firstVisit) persist();
syncControls();
showTab('list');
load();
setInterval(load, 10 * 60 * 1000);
