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
  sort: saved.sort ?? 'distance',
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
  color: '#a3122a',
  weight: 2,
  fillColor: '#a3122a',
  fillOpacity: 0.06,
  interactive: false,
}).addTo(map);
const centerPin = L.marker([state.lat, state.lng], {
  icon: L.divIcon({ className: 'center-pin', html: '<span><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="16" cy="16" r="7.5" fill="none" stroke="currentColor" stroke-width="2.4" opacity=".7"/><circle cx="16" cy="16" r="3" fill="currentColor"/></svg></span>', iconSize: [0, 0] }),
  keyboard: false,
  interactive: false,
  zIndexOffset: 2000,
}).addTo(map);
const pinLayer = L.layerGroup().addTo(map);
const zoomClass = () => map.getContainer().classList.toggle('far', map.getZoom() < 16);
map.on('zoomend', () => {
  zoomClass();
  drawPins(lastShown);
});
zoomClass();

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

// De första korten i listan (i vald sortering) visar sitt belopp även utzoomat.
// Antal belopp på kartan beror på zoom; resten visas som prickar.
const maxLabels = () => (map.getZoom() < 13 ? 8 : map.getZoom() < 15 ? 25 : 80);

let lastShown = [];

// Välj vilka nålar som får belopp: de första i listan, men bara de som inte
// skulle täcka en annan etikett eller mittpunkten på kartan.
function pickLabels(shown) {
  const taken = [map.latLngToContainerPoint([state.lat, state.lng])];
  const out = new Set();
  const limit = maxLabels();
  for (const l of shown) {
    if (out.size >= limit) break;
    const p = map.latLngToContainerPoint([l.lat, l.lng]);
    if (taken.some((q) => Math.abs(q.x - p.x) < 46 && Math.abs(q.y - p.y) < 30)) continue;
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
      zIndexOffset: labelled ? 500 - i : 0,
      icon: L.divIcon({
        className: `pin${labelled ? ' labelled' : ''}${isNew(l) ? ' is-new' : ''}${l.id === activeId ? ' is-active' : ''}`,
        html: `<b style="background:var(--m-${{ queue: 'queue', first: 'first', lottery: 'lottery', sublet: 'sublet', sale: 'sale' }[method(l)]})">${pinLabel(l)}</b>`,
        iconSize: [0, 0],
      }),
      title: `${l.address ?? l.title}, ${kr(cost(l))} kr/mån`,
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

function ticket(l, i) {
  const m = method(l);
  const sale = l.kind === 'bostadsratt';
  const big = sale ? l.price : cost(l);
  const sub = sale ? `Avgift ${kr(l.fee)} kr/mån` : kindName[l.kind];
  const facts = [
    l.rooms != null ? `<span><b>${String(l.rooms).replace('.', ',')}</b> rum</span>` : '',
    l.sqm != null ? `<span><b>${String(Math.round(l.sqm * 10) / 10).replace('.', ',')}</b> kvm</span>` : '',
    moveIn(l.move_in) ? `<span>Inflytt <b>${esc(moveIn(l.move_in))}</b></span>` : '',
  ].join('');
  const also = l.alsoOn?.length
    ? `<p class="also">Finns även hos ${l.alsoOn.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.source)}</a>`).join(', ')}</p>`
    : '';
  return `<li data-key="${esc(l.id)}" style="animation-delay:${Math.min(i, 12) * 30}ms" class="${l.id === activeId ? 'is-active' : ''}">
    <article class="ticket ${l.id === activeId ? 'is-active' : ''}" data-m="${m}" aria-label="${esc(l.address ?? l.title)}">
      <div class="ticket-band"><span>${esc(l.how_to_apply || 'Okänt sätt att söka')}</span>${isNew(l) ? '<span class="new">Ny</span>' : ''}</div>
      <div class="ticket-body">
        <div class="ticket-num">${big != null ? `${kr(big)}<small>${sale ? 'kr' : 'kr/mån'}</small>` : `<span class="ticket-num-none">${sale ? 'Pris ej satt' : 'Hyra saknas'}</span>`}</div>
        <div class="ticket-dist"><b>${l._km.toLocaleString('sv-SE', { maximumFractionDigits: 1 })} km</b>från punkten</div>
        <div class="ticket-sub">${esc(sub)}</div>
      </div>
      <div class="ticket-facts">${facts || '<span>Storlek okänd</span>'}</div>
      <div class="ticket-addr"><strong>${esc(l.address ?? l.title)}</strong><span>${esc([l.area, l.city].filter(Boolean).join(', '))}${l.approx_loc ? ' · ungefärlig plats på kartan' : ''}</span></div>
      ${l.extra ? `<p class="ticket-extra">${esc(l.extra)}</p>` : ''}
      ${also}
      <div class="ticket-foot"><span>${esc(l.sourceName)}</span><a href="${esc(l.url)}" target="_blank" rel="noopener">Till annonsen ${extIcon}</a></div>
    </article>
  </li>`;
}

function render() {
  const shown = visible();
  $('#tickets').innerHTML = shown.length
    ? shown.map(ticket).join('')
    : `<li class="empty"><strong>Inga lägenheter här just nu</strong>Prova att öka radien, flytta punkten eller lätta på filtren.</li>`;
  const fresh = shown.filter(isNew).length;
  $('#list-count').innerHTML = `<b>${nf.format(shown.length)}</b> lägenheter inom ${state.radiusKm.toLocaleString('sv-SE')}\u00a0km${fresh ? ` <small>· ${fresh} nya sedan förra besöket</small>` : ''}`;
  document.querySelector('[data-count]').textContent = shown.length;
  drawPins(shown);
  watchSummary();
}

function select(key, { scrollList = false, pan = false } = {}) {
  activeId = key;
  state.seen.add(key);
  persist();
  document.querySelectorAll('.tickets > li').forEach((li) => {
    const on = li.dataset.key === key;
    li.classList.toggle('is-active', on);
    li.querySelector('.ticket')?.classList.toggle('is-active', on);
    if (on) li.querySelector('.new')?.remove();
  });
  markers.forEach((m, k) => {
    const el = m.getElement();
    if (!el) return;
    el.classList.toggle('is-active', k === key);
    if (k === key) el.classList.remove('is-new');
  });
  if (scrollList) {
    if (!desktop.matches) showTab('list');
    document.querySelector(`.tickets > li[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (pan) {
    const m = markers.get(key);
    if (m && !map.getBounds().pad(-0.1).contains(m.getLatLng())) map.panTo(m.getLatLng());
  }
}

$('#tickets').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-key]');
  if (!li || e.target.closest('a')) return;
  select(li.dataset.key, { pan: true });
  if (!desktop.matches) $('#map').scrollIntoView({ behavior: 'smooth' });
});
$('#tickets').addEventListener('mouseover', (e) => {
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
  document.querySelectorAll('input[name="kind"]').forEach((c) => (c.checked = state.kinds.includes(c.value)));
  $('#sort').value = state.sort;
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
document.querySelectorAll('input[name="kind"]').forEach((c) =>
  c.addEventListener('change', () => {
    state.kinds = [...document.querySelectorAll('input[name="kind"]:checked')].map((x) => x.value);
    render();
    persist();
  }),
);
$('#sort').addEventListener('change', (e) => {
  state.sort = e.target.value;
  render();
  persist();
});
$('#reset').addEventListener('click', () => {
  state.filters = {};
  state.kinds = ['hyresratt', 'student', 'bostadsratt'];
  syncControls();
  render();
  persist();
});

// ---------- flikar ----------

function showTab(name) {
  for (const t of ['list', 'filter', 'watch']) {
    const on = t === name;
    $(`#tab-${t}`).setAttribute('aria-selected', on);
    $(`#panel-${t}`).hidden = !on;
  }
}
document.querySelectorAll('.tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => showTab(b.id.slice(4))));
function layoutTabs() {
  if (desktop.matches && $('#tab-list').getAttribute('aria-selected') === 'true') showTab('filter');
}
desktop.addEventListener('change', layoutTabs);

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
    msg.textContent = 'Välj minst en typ under Filter innan du startar bevakningen.';
    return;
  }
  email.removeAttribute('aria-invalid');
  state.email = email.value.trim();
  persist();
  const btn = e.target.querySelector('button');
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
      $('#tickets').classList.add('is-intro');
      setTimeout(() => $('#tickets').classList.remove('is-intro'), 800);
      map.fitBounds(circle.getBounds(), { padding: [20, 20] });
    }
    $('#updated').textContent = `Uppdaterad ${new Date(data.updated).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`;
    render();
  } catch {
    $('#list-count').textContent = 'Kunde inte hämta lägenheterna.';
    $('#tickets').innerHTML = '<li class="empty"><strong>Något gick fel</strong>Ladda om sidan om en liten stund.</li>';
  }
}

let loaded = false;
addEventListener('pagehide', () => {
  state.lastVisit = Date.now();
  persist();
});
if (!saved.firstVisit) persist();
syncControls();
showTab(desktop.matches ? 'filter' : 'list');
load();
setInterval(load, 10 * 60 * 1000);
