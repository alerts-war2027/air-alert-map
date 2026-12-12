const countries = { UA: 'Україна', RU: 'Росія' };
const views = {
  ALL: [[41, 19], [61, 63]],
  UA: [[43.8, 21.8], [52.6, 40.5]],
  RU: [[41, 19], [82, 191]],
};
const colors = { air: '#f28479', missile: '#f28479', uav: '#f0b45e', stale: '#b79adf' };
const names = { air: 'Повітряна тривога', missile: 'Ракетна небезпека', uav: 'Загроза БпЛА' };
const priority = { uav: 1, air: 2, missile: 3 };
const time = new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' });
const dateTime = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
const feeds = {
  UA: { status: 'loading', updated: null, entries: new Map() },
  RU: { status: 'loading', updated: null, entries: new Map() },
};
const regions = new Map();
const map = L.map('map', {
  zoomControl: false, minZoom: 2, maxZoom: 9, zoomSnap: 0.25,
  maxBounds: [[24, -42], [84, 218]],
});
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.geoboundaries.org/">geoBoundaries</a>');
map.createPane('basemap').style.zIndex = '240';
const basemapRenderer = L.canvas({ pane: 'basemap', padding: 0.25 });
const cityLabels = L.layerGroup();
for (const [name, lat, lon] of [
  ['Київ', 50.45, 30.52], ['Львів', 49.84, 24.03], ['Харків', 49.99, 36.23],
  ['Одеса', 46.48, 30.72], ['Дніпро', 48.46, 35.05], ['Сімферополь', 44.95, 34.10],
  ['Москва', 55.75, 37.62], ['Санкт-Петербург', 59.94, 30.31], ['Казань', 55.79, 49.12],
  ['Єкатеринбург', 56.84, 60.60], ['Новосибірськ', 55.03, 82.92], ['Іркутськ', 52.29, 104.28],
  ['Якутськ', 62.03, 129.73], ['Владивосток', 43.12, 131.89],
]) {
  L.marker([lat, lon], {
    interactive: false,
    keyboard: false,
    icon: L.divIcon({ className: 'city-label', html: name, iconSize: [0, 0] }),
  }).addTo(cityLabels);
}
cityLabels.addTo(map);
let country = 'ALL';
let selectedRegion = null;
let listSignature;
const hoursLimit = 4 * 60 * 60_000;

function fitView() {
  map.fitBounds(views[country], { paddingTopLeft: [14, 54], paddingBottomRight: [14, 42] });
}
fitView();
map.on('popupclose', () => { selectedRegion = null; });

async function geometry(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Map geometry unavailable');
  return response.json();
}

async function loadBasemap() {
  const [land, lakes] = await Promise.all([geometry('./base-land.geojson'), geometry('./base-lakes.geojson')]);
  for (const [data, fillColor, color] of [[land, '#253032', '#3d4b4c'], [lakes, '#151d20', '#314042']]) {
    const style = { renderer: basemapRenderer, interactive: false, fillColor, fillOpacity: 1, color, weight: 0.7 };
    L.geoJSON(data, style).addTo(map);
    L.geoJSON(data, {
      ...style, coordsToLatLng: ([lon, lat]) => L.latLng(lat, lon + 360),
    }).addTo(map);
  }
}
loadBasemap().catch(() => { /* Administrative boundaries remain usable. */ });

function label(code, fallback = code) {
  return ukraine[code]?.[1] || russia[code.slice(3)] || fallback;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function regionState(code) {
  const feed = feeds[code.slice(0, 2)];
  const entry = feed.entries.get(code);
  const stale = feed.status === 'stale' || feed.status === 'offline'
    || entry?.stale || (entry?.expires && entry.expires <= Date.now());
  if (entry) return { entry, marker: stale ? 'stale' : entry.kind };
  if (code.startsWith('UA') && !ukraine[code]?.[0]) return { marker: 'unknown', note: 'Джерело не охоплює регіон' };
  return {
    marker: 'unknown',
    note: feed.status === 'fresh' ? 'Джерело не повідомляє про активну тривогу' : 'Актуальний стан недоступний',
  };
}

function regionStyle(code) {
  const dim = country !== 'ALL' && !code.startsWith(country);
  const { marker } = regionState(code);
  const active = !dim && marker !== 'unknown';
  const border = dim ? '#394849' : code.startsWith('UA') ? '#8aa28d' : '#596e70';
  return {
    color: active ? colors[marker] : border,
    weight: active ? 1.1 : 0.8,
    fillColor: active ? colors[marker] : code.startsWith('UA') ? '#506c61' : '#3f575a',
    fillOpacity: active ? (marker === 'stale' ? 0.32 : 0.44) : dim ? 0.11 : 0.23,
    dashArray: marker === 'stale' && !dim ? '4 4' : null,
  };
}

function description(state) {
  const { entry, marker, note } = state;
  if (!entry) return note;
  if (marker === 'stale') return 'Застарілі дані';
  return names[entry.kind] + (entry.partial ? ' · частина регіону' : '');
}

function popup(code) {
  const state = regionState(code);
  const body = element('div');
  body.append(element('strong', '', label(code)), element('span', 'popup-state', description(state)));
  if (state.entry?.since) body.append(element('span', 'popup-state', 'Початок: ' + dateTime.format(state.entry.since)));
  if (state.entry?.areas?.length) {
    const areas = element('ul', 'popup-areas');
    for (const area of state.entry.areas) areas.append(element('li', '', area));
    body.append(areas);
  }
  return body;
}

async function loadRegions(file) {
  L.geoJSON(await geometry('./regions-' + file + '.geojson'), {
    coordsToLatLng([lon, lat]) {
      return L.latLng(lat, file === 'RUS' && lon < 0 ? lon + 360 : lon);
    },
    style: feature => regionStyle(feature.properties.shapeISO),
    onEachFeature(feature, layer) {
      const code = feature.properties.shapeISO;
      regions.set(code, layer);
      layer.bindTooltip(label(code, feature.properties.shapeName), { sticky: true });
      layer.bindPopup(() => popup(code), { maxHeight: 210 });
      layer.on('popupopen', () => { selectedRegion = code; });
    },
  }).addTo(map);
}

const geometryStatus = document.getElementById('map-message');
Promise.allSettled([loadRegions('UKR'), loadRegions('RUS')]).then(results => {
  const missing = results.flatMap((result, index) => result.status === 'rejected' ? [index === 0 ? 'Україна' : 'Росія'] : []);
  geometryStatus.hidden = missing.length === 0;
  if (missing.length) geometryStatus.textContent = 'Межі недоступні · ' + missing.join(', ');
});

function focusRegion(code) {
  const layer = regions.get(code);
  if (!layer) return;
  map.fitBounds(layer.getBounds(), { maxZoom: 7, padding: [45, 45] });
  layer.openPopup();
}

const list = document.getElementById('alert-list');
function render() {
  for (const [code, layer] of regions) layer.setStyle(regionStyle(code));
  if (selectedRegion) regions.get(selectedRegion).setPopupContent(popup(selectedRegion));

  const groups = [];
  let activeCount = 0;
  let hasFresh = false;
  for (const [id, feed] of Object.entries(feeds)) {
    const clock = document.getElementById('clock-' + id);
    clock.dataset.status = feed.status;
    clock.textContent = {
      loading: 'Завантаження',
      fresh: time.format(feed.updated) + ' · Київ',
      stale: 'Дані застаріли',
      offline: 'Немає зв’язку',
    }[feed.status];
    clock.title = feed.updated ? 'Останні дані · ' + dateTime.format(feed.updated) + ' (Київ)' : '';

    if (country !== 'ALL' && id !== country) continue;
    const rows = [...feed.entries.keys()].map(code => ({ code, ...regionState(code) }))
      .sort((a, b) => (a.marker === 'stale') - (b.marker === 'stale')
        || priority[b.entry.kind] - priority[a.entry.kind] || label(a.code).localeCompare(label(b.code), 'uk'));
    activeCount += rows.filter(row => row.marker !== 'stale').length;
    hasFresh ||= feed.status === 'fresh';
    groups.push({ id, rows, status: feed.status });
  }
  document.getElementById('total').textContent = hasFresh ? activeCount : '—';
  const signature = JSON.stringify(groups);
  if (signature === listSignature) return;
  listSignature = signature;
  const focusedCode = list.contains(document.activeElement) ? document.activeElement.dataset.code : null;
  const scrollTop = list.scrollTop;
  list.replaceChildren();
  for (const { id, rows, status } of groups) {
    const group = element('section', 'group');
    group.append(element('h3', '', countries[id]));
    if (!rows.length) group.append(element('p', 'empty', {
      loading: 'Очікуємо дані…',
      fresh: 'Джерело не повідомляє про активні тривоги.',
      stale: 'Дані джерела застаріли.',
      offline: 'Джерело тимчасово недоступне.',
    }[status]));
    for (const row of rows) {
      const button = element('button', 'alert-row');
      button.type = 'button';
      button.dataset.code = row.code;
      button.onclick = () => focusRegion(row.code);
      const line = element('span');
      line.append(element('b', '', label(row.code)), element('small', '', description(row)));
      button.append(element('i', 'swatch ' + row.marker), line);
      if (row.entry.since) {
        const started = element('span', 'entry-time', time.format(row.entry.since));
        started.title = dateTime.format(row.entry.since) + ' · Київ';
        button.append(started);
      }
      group.append(button);
    }
    list.append(group);
  }
  list.scrollTop = scrollTop;
  if (focusedCode) list.querySelector('[data-code="' + focusedCode + '"]')?.focus({ preventScroll: true });
}

document.querySelectorAll('[data-country]').forEach(button => {
  button.onclick = () => {
    country = button.dataset.country;
    document.querySelectorAll('[data-country]').forEach(control => {
      control.setAttribute('aria-pressed', String(control === button));
    });
    map.closePopup();
    fitView();
    render();
  };
});
document.getElementById('zoom-in').onclick = () => map.zoomIn(0.75);
document.getElementById('zoom-out').onclick = () => map.zoomOut(0.75);
document.getElementById('reset').onclick = fitView;
document.getElementById('sources-button').onclick = () => document.getElementById('sources').showModal();

function parseTime(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function update(id, updated, entries, stale = false) {
  if (!updated) throw new Error('Missing source timestamp');
  feeds[id] = { updated, entries, status: stale || Date.now() - updated > 180_000 ? 'stale' : 'fresh' };
  render();
}

function failure(id) {
  const feed = feeds[id];
  feed.status = feed.updated ? 'stale' : 'offline';
  render();
}

async function read(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error('Alert source returned HTTP ' + response.status);
  return response.json();
}

async function refreshUkraine() {
  try {
    const body = await read('https://tryvoha.online/api/v1/alerts');
    if (!Array.isArray(body.alerts) || typeof body.stale !== 'boolean') throw new Error('Invalid snapshot');
    const entries = new Map();
    for (const alert of body.alerts) {
      const code = uaCodes[alert.oblast_id ?? ukrainianCityParents[alert.id] ?? alert.id];
      if (!code || !['red', 'yellow'].includes(alert.level)) continue;
      const kind = alert.level === 'yellow' ? 'uav' : 'air';
      const since = parseTime(alert.started_at);
      const partial = Boolean(alert.oblast_id || ukrainianCityParents[alert.id]);
      const previous = entries.get(code);
      if (previous && priority[kind] < priority[previous.kind]) continue;
      const entry = previous?.kind === kind ? previous : { kind, since, partial: true, areas: [] };
      if (since && (!entry.since || since < entry.since)) entry.since = since;
      entry.partial &&= partial;
      if (partial && typeof alert.name_uk === 'string') entry.areas.push(alert.name_uk);
      entries.set(code, entry);
    }
    update('UA', parseTime(body.source_updated_at), entries, body.stale);
  } catch {
    failure('UA');
  } finally {
    setTimeout(refreshUkraine, 30_000);
  }
}

const ruBase = 'https://api.errata.page/api/v1/';
const iso = '?codes=iso';
function updateRussia(body) {
  if (!Array.isArray(body.active)) throw new Error('Invalid snapshot');
  const entries = new Map();
  for (const alert of body.active) {
    if (!alert.region?.startsWith('RU-') || !Object.hasOwn(russia, alert.region.slice(3))) continue;
    const kind = alert.state?.includes('missile') ? 'missile'
      : alert.aviation || alert.air_raid || alert.state !== 'uav' ? 'air' : 'uav';
    const last = parseTime(alert.last);
    entries.set(alert.region, {
      kind, since: parseTime(alert.since), stale: alert.stale === true,
      expires: last ? last + hoursLimit : null,
    });
  }
  update('RU', parseTime(body.updated), entries);
}

let stream;
let streamTimer;
let retryTimer;
let pollCount = 0;

function closeStream() {
  stream?.close();
  stream = null;
  clearTimeout(streamTimer);
}

async function fallbackRussia() {
  closeStream();
  try {
    updateRussia(await read(ruBase + 'active' + iso));
  } catch {
    failure('RU');
  }
  pollCount++;
  retryTimer = setTimeout(pollCount >= 3 ? connectRussia : fallbackRussia, 60_000);
}

function connectRussia() {
  closeStream();
  clearTimeout(retryTimer);
  if (!window.EventSource) {
    fallbackRussia();
    return;
  }
  const connection = new EventSource(ruBase + 'stream' + iso);
  stream = connection;
  streamTimer = setTimeout(fallbackRussia, 9_000);
  connection.addEventListener('state', event => {
    if (stream !== connection) return;
    try {
      updateRussia(JSON.parse(event.data));
      pollCount = 0;
      clearTimeout(streamTimer);
      // Renew the snapshot periodically to catch stale flags without a transition.
      streamTimer = setTimeout(connectRussia, 110_000);
    } catch {
      fallbackRussia();
    }
  });
  for (const name of ['change', 'retraction', 'provisional_cleared']) {
    connection.addEventListener(name, () => {
      if (stream !== connection) return;
      clearTimeout(streamTimer);
      // Reopen for a complete snapshot with timestamps and coverage flags.
      streamTimer = setTimeout(connectRussia, 1_000);
    });
  }
  connection.onerror = () => {
    if (stream === connection) fallbackRussia();
  };
}

render();
refreshUkraine();
connectRussia();
setInterval(() => {
  let changed = false;
  for (const [id, feed] of Object.entries(feeds)) {
    if (feed.status === 'fresh' && Date.now() - feed.updated > 180_000) {
      failure(id);
      changed = true;
    }
  }
  if (!changed && [...feeds.RU.entries.values()].some(entry => entry.expires > Date.now() - 15_000 && entry.expires <= Date.now())) render();
}, 15_000);
