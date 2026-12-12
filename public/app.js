const countries = { UA: 'Україна', RU: 'Росія' };
const views = {
  ALL: [[41, 19], [61, 63]],
  UA: [[43.8, 21.8], [52.6, 40.5]],
  RU: [[41, 19], [82, 191]],
};
const colors = { air: '#f28479', missile: '#f28479', uav: '#f0b45e' };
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
const districts = new Map();
const map = L.map('map', {
  zoomControl: false, fadeAnimation: false, minZoom: 2, maxZoom: 9, zoomSnap: 0.25,
  maxBounds: [[24, -42], [84, 218]],
});
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.geoboundaries.org/">geoBoundaries</a>');
map.createPane('basemap').style.zIndex = '240';
map.createPane('districts').style.zIndex = '410';
const districtLayer = L.layerGroup().addTo(map);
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
let activeTooltip = null;
let listSignature;
const maxFeedAge = 180_000;

function fitView() {
  map.fitBounds(views[country], { paddingTopLeft: [14, 54], paddingBottomRight: [14, 42] });
}
fitView();
map.on('popupclose', () => { selectedRegion = null; });
map.on('tooltipopen', ({ tooltip }) => {
  const previous = activeTooltip;
  activeTooltip = tooltip;
  if (previous && previous !== tooltip) map.closeTooltip(previous);
});
map.on('tooltipclose', ({ tooltip }) => {
  if (activeTooltip === tooltip) activeTooltip = null;
});
function clearTooltip() {
  if (activeTooltip) map.closeTooltip(activeTooltip);
}
map.getContainer().addEventListener('mouseleave', clearTooltip);
map.on('movestart zoomstart', clearTooltip);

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
  return districts.get(code)?.name || ukraine[code]?.[1] || russia[code.slice(3)] || fallback;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function regionState(code) {
  const feed = feeds[code.slice(0, 2)];
  const district = districts.get(code);
  const parentEntry = district ? feed.entries.get(district.parent) : null;
  const localEntry = district && parentEntry?.districts.get(district.alertId);
  const entry = district
    ? localEntry || (parentEntry?.whole && { ...parentEntry.whole, inherited: true })
    : feed.entries.get(code);
  const stale = feed.status === 'stale' || feed.status === 'offline' || entry?.stale;
  if (stale) return { marker: 'unknown', note: 'Актуальний стан недоступний' };
  if (entry) return { entry, marker: entry.kind };
  if (district ? !district.alertId : code.startsWith('UA') && !ukraine[code]?.[0]) {
    return { marker: 'unknown', note: 'Джерело не охоплює регіон на цьому рівні' };
  }
  return {
    marker: 'unknown',
    note: feed.status === 'fresh' ? 'Джерело не повідомляє про активну тривогу' : 'Актуальний стан недоступний',
  };
}

function regionStyle(code) {
  const dim = country !== 'ALL' && !code.startsWith(country);
  const { entry, marker } = regionState(code);
  const active = !dim && marker !== 'unknown';
  const partial = code.startsWith('UA') && entry && !entry.whole;
  const fillMarker = entry?.whole?.kind ?? marker;
  const fill = active && !partial;
  const border = dim ? '#394849' : code.startsWith('UA') ? '#8aa28d' : '#596e70';
  return {
    color: active ? colors[marker] : border,
    weight: active ? 1.1 : 0.8,
    fillColor: fill ? colors[fillMarker] : code.startsWith('UA') ? '#506c61' : '#3f575a',
    fillOpacity: fill ? 0.44 : dim ? 0.11 : 0.23,
    dashArray: active && partial ? '4 4' : null,
  };
}

function renderDistricts() {
  const showBoundaries = country === 'UA' || map.getZoom() >= 6;
  for (const [code, district] of districts) {
    const { entry, marker } = regionState(code);
    const active = entry && !entry.inherited;
    const { layer } = district;
    if (country === 'RU' || (!showBoundaries && !active)) {
      districtLayer.removeLayer(layer);
      continue;
    }
    layer.setStyle({
      color: active ? colors[marker] : '#687c76',
      weight: active ? 1.1 : 0.55,
      fillColor: active ? colors[marker] : '#506c61',
      fillOpacity: active ? 0.55 : 0,
    });
    if (!districtLayer.hasLayer(layer)) districtLayer.addLayer(layer);
  }
}
map.on('zoomend', renderDistricts);

function description(state) {
  const { entry, note } = state;
  if (!entry) return note;
  const scope = entry.inherited ? ' · оголошено по області' : entry.partial ? ' · частина регіону' : '';
  return names[entry.kind] + scope;
}

function popup(code) {
  const state = regionState(code);
  const body = element('div');
  body.append(element('strong', '', label(code)), element('span', 'popup-state', description(state)));
  if (state.entry?.since) body.append(element('span', 'popup-state', 'Початок: ' + dateTime.format(state.entry.since)));
  if (state.entry?.last) {
    body.append(element('span', 'popup-state', 'Останнє повідомлення: ' + dateTime.format(state.entry.last)));
  }
  const url = state.entry?.sourceUrl;
  if (state.entry?.source === 'official' || url) {
    const source = element('span', 'popup-state', 'Джерело: ');
    if (url) {
      const link = element('a', '', state.entry.source === 'official' ? 'офіційний канал' : '@radarrussiia у Telegram');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      source.append(link);
    } else {
      source.append('офіційне повідомлення за даними errata');
    }
    body.append(source);
  }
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

async function loadDistricts() {
  const data = await geometry('./districts-UKR.geojson');
  L.geoJSON(data, {
    pane: 'districts',
    onEachFeature(feature, layer) {
      const code = 'UA-district-' + feature.properties.name;
      districts.set(code, { ...feature.properties, layer });
      layer.bindTooltip(label(code), { sticky: true });
      layer.bindPopup(() => popup(code));
      layer.on('popupopen', () => { selectedRegion = code; });
    },
  });
  renderDistricts();
}

const geometryStatus = document.getElementById('map-message');
const geometryLabels = ['Україна', 'Росія', 'райони України'];
Promise.allSettled([loadRegions('UKR'), loadRegions('RUS'), loadDistricts()]).then(results => {
  const missing = results.flatMap((result, index) => result.status === 'rejected' ? [geometryLabels[index]] : []);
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
  renderDistricts();
  if (selectedRegion) {
    const layer = regions.get(selectedRegion) || districts.get(selectedRegion)?.layer;
    layer?.setPopupContent(popup(selectedRegion));
  }

  const groups = [];
  let activeCount = 0;
  let hasFresh = false;
  for (const [id, feed] of Object.entries(feeds)) {
    const clock = document.getElementById('clock-' + id);
    clock.dataset.status = feed.status;
    clock.textContent = {
      loading: 'Завантаження',
      fresh: time.format(feed.updated) + ' · Київ',
      stale: 'Немає актуальних даних',
      offline: 'Немає зв’язку',
    }[feed.status];
    clock.title = feed.status === 'fresh' ? 'Останні дані · ' + dateTime.format(feed.updated) + ' (Київ)' : '';

    if (country !== 'ALL' && id !== country) continue;
    const rows = [...feed.entries.keys()].map(code => ({ code, ...regionState(code) }))
      .filter(row => row.entry)
      .sort((a, b) => priority[b.entry.kind] - priority[a.entry.kind] || label(a.code).localeCompare(label(b.code), 'uk'));
    activeCount += rows.length;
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
      fresh: 'Немає актуальних повідомлень про тривоги.',
      stale: 'Актуальні дані джерела недоступні.',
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
  feeds[id] = { updated, entries, status: stale || Date.now() - updated > maxFeedAge ? 'stale' : 'fresh' };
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
      const entry = entries.get(code) ?? { kind, since, partial, areas: [], districts: new Map() };
      if (priority[kind] > priority[entry.kind]) Object.assign(entry, { kind, since, partial });
      if (kind === entry.kind) {
        if (since && (!entry.since || since < entry.since)) entry.since = since;
        entry.partial &&= partial;
      }
      if (!partial && (!entry.whole || priority[kind] >= priority[entry.whole.kind])) entry.whole = { kind, since };
      if (alert.type === 'district') entry.districts.set(alert.id, { kind, since });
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
const telegramAlertChannel = 'radarrussiia';
const confirmedRussianClears = new Map();

function officialAlertUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === 'https:' && !url.username && !url.password
    && ['max.ru', 't.me'].includes(url.hostname) ? url.href : null;
}

function updateRussia(body) {
  if (!Array.isArray(body.active)) throw new Error('Invalid snapshot');
  const updated = parseTime(body.updated);
  if (updated && updated < feeds.RU.updated) throw new Error('Outdated Russia snapshot');
  const entries = new Map();
  for (const alert of body.active) {
    if (!alert.region?.startsWith('RU-') || !Object.hasOwn(russia, alert.region.slice(3))) continue;
    const kind = alert.state === 'both' || alert.state?.includes('missile') ? 'missile'
      : alert.aviation || alert.air_raid || alert.state !== 'uav' ? 'air' : 'uav';
    const since = parseTime(alert.since);
    const last = parseTime(alert.last);
    const cleared = confirmedRussianClears.get(alert.region);
    if (cleared && (last ?? since ?? Infinity) <= cleared) continue;
    const telegramReported = Array.isArray(alert.by) && alert.by.includes(telegramAlertChannel);
    entries.set(alert.region, {
      kind, since, last, stale: alert.stale === true, source: alert.source,
      sourceUrl: alert.source === 'official' ? officialAlertUrl(alert.source_url)
        : telegramReported ? 'https://t.me/' + telegramAlertChannel : null,
    });
  }
  update('RU', updated, entries);
}

function acceptRussianClear(change) {
  if (change.to !== 'clear' || change.ended !== 'all_clear') return;
  const feed = feeds.RU;
  const previous = feed.entries.get(change.region);
  const cleared = parseTime(change.cleared_at || change.at);
  if (!previous || !cleared || cleared <= (previous.last ?? previous.since ?? Infinity)) return;
  confirmedRussianClears.set(change.region, cleared);
  feed.entries.delete(change.region);
  render();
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
    connection.addEventListener(name, event => {
      if (stream !== connection) return;
      if (name === 'change') {
        try {
          acceptRussianClear(JSON.parse(event.data));
        } catch {
          // The next complete snapshot is still authoritative.
        }
      }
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
function checkFeedAge() {
  for (const [id, feed] of Object.entries(feeds)) {
    if (feed.status === 'fresh' && Date.now() - feed.updated > maxFeedAge) failure(id);
  }
}
setInterval(checkFeedAge, 15_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkFeedAge();
});
window.addEventListener('pageshow', checkFeedAge);
