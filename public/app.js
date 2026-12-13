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
const kyivDay = new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: 'numeric', day: 'numeric' });
// Time only for today's alerts (Kyiv calendar day); earlier ones also show the date.
function startedAt(date) {
  return kyivDay.format(date) === kyivDay.format(new Date()) ? time.format(date) : dateTime.format(date);
}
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
map.createPane('tracks').style.zIndex = '450';
const trackLayer = L.layerGroup().addTo(map);
const trackLayers = new Map();
// Validated pair for the dark map (dataviz validate_palette.js): amber drones, magenta missiles/jets.
const trackColors = { uav: '#c98a22', jet: '#e0559a', missile: '#e0559a' };
const trackNames = { uav: 'БпЛА', jet: 'Реактивні БпЛА', missile: 'Ракети' };
const trackChannels = ['radarrussiia', 'locatorru', 'vrv_radar', 'radar_peterburg', 'radar_rostov', 'radar_kaluga', 'Radar_Orel',
  'radar_omskkk', 'radar_moscoww', 'radar_kras', 'radar_tgn', 'radar_volgograd', 'radar_voronezh', 'radar_tver', 'radar_tuIa',
  'lpr1_Bryansk_alarm', 'lpr1_Kursk_alarm', 'lpr1_Belgorod_alarm', 'lpr1_Voronezh_alarm', 'lpr1_Rostov_alarm', 'lpr1_Krasnodar_alarm', 'RDFradar'];
// Own simple silhouettes, nose up; rotated to the course on the map.
const trackIcons = {
  // Narrow delta wing with wingtip fins, a spine and a pusher propeller, unlike the plane-shaped jet icon.
  uav: '<path d="M12 1.2C12.8 1.2 13.3 2.4 13.6 3.8L19.6 16.4V13.4H20.9V19.2L13.4 17.4L12 18.4L10.6 17.4L3.1 19.2V13.4H4.4V16.4L10.4 3.8C10.7 2.4 11.2 1.2 12 1.2Z"/>'
    + '<path d="M12 4.5V16.5" style="stroke:#5a3c08;stroke-width:1.4;fill:none"/><ellipse cx="12" cy="20.3" rx="2.6" ry=".9"/>',
  jet: '<path d="M12 1.5C12.9 3 13.2 5 13.2 7.5L19.5 15.5V17.5L13.2 14V19L15 21V22.5L12 21.5 9 22.5V21L10.8 19V14L4.5 17.5V15.5L10.8 7.5C10.8 5 11.1 3 12 1.5Z"/>',
  missile: '<path d="M12 1C13.3 2.6 13.6 4.6 13.6 6.5V16.5L16.5 20.5V22H13.6V20.5H10.4V22H7.5V20.5L10.4 16.5V6.5C10.4 4.6 10.7 2.6 12 1Z"/>',
};
for (const node of document.querySelectorAll('[data-track-icon]')) {
  node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:' + trackColors[node.dataset.trackIcon] + '">'
    + trackIcons[node.dataset.trackIcon] + '</svg>';
}
// How many fly together: icon size, formation and line weight grow with the group.
const trackSizes = {
  single: { name: 'одиночний або без кількості', icon: 22, weight: 2, formation: [[0, 0]] },
  several: { name: 'кілька', icon: 30, weight: 2.8, formation: [[-5, 3], [5, -3]] },
  group: { name: 'група', icon: 36, weight: 3.8, formation: [[0, -7], [-7, 5], [7, 5]] },
  mass: { name: 'кілька груп / масовано', icon: 44, weight: 5, formation: [[0, -10], [-9, 1], [9, 1], [-4, 11], [4, 11]] },
};
for (const node of document.querySelectorAll('[data-track-group]')) {
  node.innerHTML = '<svg viewBox="-6 -6 36 36" aria-hidden="true" style="fill:' + trackColors[node.dataset.trackGroup] + '">'
    + [[0, -7], [-7, 5], [7, 5]].map(([dx, dy]) => '<g transform="translate(' + (12 + dx) + ' ' + (12 + dy) + ') scale(.62) translate(-12 -12)">'
      + trackIcons[node.dataset.trackGroup] + '</g>').join('') + '</svg>';
}
const compassNames = ['північ', 'північний схід', 'схід', 'південний схід', 'південь', 'південний захід', 'захід', 'північний захід'];
const compassShort = ['Пн', 'Пн-Сх', 'Сх', 'Пд-Сх', 'Пд', 'Пд-Зх', 'Зх', 'Пн-Зх'];
let showTracks = true;
// Group-size filter: show only routes of at least this size. Remembered between visits.
const sizeOrder = ['single', 'several', 'group', 'mass'];
const sizeFilters = [
  ['single', 'Усі'], ['several', 'Від 2'], ['group', 'Групи 5+'], ['mass', 'Масовані'],
];
let minSize = sizeOrder.includes(localStorage.getItem('minTrackSize')) ? localStorage.getItem('minTrackSize') : 'single';
let trackSignature;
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
// Routes older than this are not shown (the Worker uses the same window, `trackAge` in drones.mjs).
const trackWindow = 60 * 60_000;
const trackWindowLabel = trackWindow >= 3_600_000 ? trackWindow / 3_600_000 + ' год' : trackWindow / 60_000 + ' хв';
// Last good Russian snapshot is kept in the browser and shown (marked as delayed, with its time) when the
// Worker or Telegram does not answer, instead of an empty map. Older than 6 hours it is not shown.
const keptSnapshotAge = 6 * 60 * 60_000;
const hasData = feed => feed.status === 'fresh' || feed.status === 'stale';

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

const telegramUkraine = new Set(['UA-43', 'UA-40']);

function regionState(code) {
  const district = districts.get(code);
  const fromTelegram = telegramUkraine.has(district?.parent ?? code);
  const feed = feeds[fromTelegram ? 'RU' : code.slice(0, 2)];
  const parentEntry = district ? feed.entries.get(district.parent) : null;
  const localEntry = district && parentEntry?.districts?.get(district.alertId);
  const parentAlert = fromTelegram ? parentEntry : parentEntry?.whole;
  const entry = district
    ? localEntry || (parentAlert && { ...parentAlert, inherited: true })
    : feed.entries.get(code);
  const stale = feed.status === 'offline' || entry?.stale;
  if (stale) return { marker: 'unknown', note: 'Актуальний стан недоступний' };
  if (entry) return { entry, marker: entry.kind, delayed: feed.status === 'stale' };
  if (!fromTelegram && (district ? !district.alertId : code.startsWith('UA') && !ukraine[code]?.[0])) {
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
  const partial = code.startsWith('UA') && !telegramUkraine.has(code) && entry && !entry.whole;
  const fillMarker = entry?.whole?.kind ?? marker;
  const fill = active && !partial;
  const report = !dim && hasData(feeds.RU) && feeds.RU.reports?.has(code);
  const border = dim ? '#394849' : code.startsWith('UA') ? '#8aa28d' : '#596e70';
  return {
    color: report ? '#8dd7ed' : active ? colors[marker] : border,
    weight: report ? 2 : active ? 1.1 : 0.8,
    fillColor: fill ? colors[fillMarker] : code.startsWith('UA') ? '#506c61' : '#3f575a',
    fillOpacity: fill ? 0.44 : dim ? 0.11 : 0.23,
    dashArray: report ? '4 3' : active && partial ? '4 4' : null,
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
  const { entry, note, delayed } = state;
  if (!entry) return note;
  const scope = entry.inherited ? ' · оголошено по області' : entry.partial ? ' · частина регіону' : '';
  return names[entry.kind] + scope + (delayed ? ' · останній відомий стан' : '');
}

function popup(code) {
  const state = regionState(code);
  const body = element('div');
  body.append(element('strong', '', label(code)), element('span', 'popup-state', description(state)));
  if (state.entry?.since) body.append(element('span', 'popup-state', 'Початок: ' + dateTime.format(state.entry.since)));
  if (state.entry?.last) {
    body.append(element('span', 'popup-state', 'Останнє повідомлення: ' + dateTime.format(state.entry.last)));
  }
  if (state.entry?.postId) {
    const link = element('a', 'popup-state telegram-post', 'Допис @radarrussiia');
    link.href = 'https://t.me/radarrussiia/' + state.entry.postId;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link);
  }
  if (hasData(feeds.RU) && feeds.RU.reports?.has(code)) {
    body.append(element('span', 'popup-state', 'Є повідомлення про збиття БпЛА за останні 30 хв'));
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
const legendToggle = document.getElementById('legend-toggle');
legendToggle.onclick = () => {
  const expanded = legendToggle.getAttribute('aria-expanded') !== 'true';
  legendToggle.setAttribute('aria-expanded', String(expanded));
  legendToggle.textContent = expanded ? 'Згорнути позначення' : 'Позначення';
};
const alertsToggle = document.getElementById('alerts-toggle');
alertsToggle.onclick = () => {
  const expanded = alertsToggle.getAttribute('aria-expanded') !== 'true';
  alertsToggle.setAttribute('aria-expanded', String(expanded));
  alertsToggle.textContent = expanded ? 'Згорнути' : 'Показати';
};
function toRad(degrees) { return degrees * Math.PI / 180; }

function distanceKm(a, b) {
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function courseDeg(a, b) {
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat))
    - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

const sector = degrees => Math.round(degrees / 45) % 8;

// Route figures derived once per track: length along the line, overall course, regions at both ends.
function routeStats(track) {
  const { points } = track;
  let km = 0;
  for (let i = 1; i < points.length; i++) km += distanceKm(points[i - 1], points[i]);
  const course = courseDeg(points[0], points.at(-1));
  const from = points.find(point => point.region)?.region ?? null;
  const to = [...points].reverse().find(point => point.region)?.region ?? null;
  // A bare compass heading has no destination region.
  return { km: Math.round(km), course: Math.round(course) % 360, from, to: track.heading ? null : to };
}

function trackTitle(track) {
  const names = track.points.map(point => point.name).filter(Boolean);
  const title = names.length ? names.join(' → ') : 'Напрямок руху';
  return track.heading ? title + ' ↗' : title;
}

function trackSummary(track) {
  const parts = [trackNames[track.kind]];
  // "single" is only the default when a post gives no number, so it is not stated.
  if (track.size !== 'single') parts.push(trackSizes[track.size].name);
  if (track.countLabel) parts.push(track.countLabel + ' од.');
  if (track.sources.length > 1) parts.push('✓ ' + track.sources.length + ' канали');
  if (track.points.some(point => point.approximate)) parts.push('приблизно');
  return parts.join(' · ');
}

function trackPopup(track) {
  const body = element('div');
  const stats = routeStats(track);
  body.append(element('strong', '', trackTitle(track)), element('span', 'popup-state', trackSummary(track)));
  body.append(element('span', 'popup-state', 'Курс: ' + compassNames[sector(stats.course)] + ' (' + stats.course + '°) · '
    + (track.heading ? 'показано ' : 'відрізок ') + '≈' + stats.km + ' км'));
  if (stats.from && stats.to && stats.from !== stats.to) {
    body.append(element('span', 'popup-state', 'Регіони: ' + label(stats.from) + ' → ' + label(stats.to)));
  }
  const minutes = Math.max(0, Math.round((Date.now() - track.time) / 60_000));
  body.append(element('span', 'popup-state', 'Повідомлення: ' + dateTime.format(track.time) + ' · Київ (' + minutes + ' хв тому)'));
  if (track.text) body.append(element('span', 'popup-state track-text', track.text));
  if (track.sources.length > 1) {
    body.append(element('span', 'popup-state', 'Підтверджено ' + track.sources.length
      + ' каналами: та сама група (≤10 хв, ≤30 км, кількість не суперечить), дрони не сумуються.'));
  }
  for (const source of track.sources) {
    const link = element('a', 'popup-state telegram-post', 'Допис @' + source.channel);
    link.href = 'https://t.me/' + source.channel + '/' + source.postId;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link);
  }
  if (track.points.some(point => point.approximate)) {
    body.append(element('span', 'popup-state', 'Пунктир — точку визначено приблизно (регіон, море або курс).'));
  }
  return body;
}

function allTracks() {
  if (!showTracks || country === 'UA' || !hasData(feeds.RU)) return [];
  // Delayed data may hold routes that are already too old.
  return (feeds.RU.tracks ?? []).filter(track => Date.now() - track.time <= trackWindow);
}

function visibleTracks() {
  const min = sizeOrder.indexOf(minSize);
  return allTracks().filter(track => sizeOrder.indexOf(track.size) >= min);
}

function renderTracks() {
  const now = Date.now();
  const shown = visibleTracks();
  // Opacity follows age, so redraw at least every few minutes.
  const signature = JSON.stringify([shown.map(track => track.channel + '/' + track.postId), Math.floor(now / 300_000)]);
  if (signature === trackSignature) return;
  trackSignature = signature;
  trackLayer.clearLayers();
  trackLayers.clear();
  for (const track of shown) {
    const age = now - track.time;
    // Fades with age: the first third of the window bright, the last third faint.
    const opacity = age < trackWindow / 3 ? 0.95 : age < trackWindow * 2 / 3 ? 0.7 : 0.45;
    const color = trackColors[track.kind];
    const latLngs = track.points.map(({ lat, lon }) => L.latLng(lat, lon < 0 ? lon + 360 : lon));
    const approximate = track.points.some(point => point.approximate);
    const group = L.featureGroup();
    L.polyline(latLngs, {
      pane: 'tracks', color, opacity, weight: trackSizes[track.size].weight,
      dashArray: approximate ? '7 6' : null, lineCap: 'round',
    }).addTo(group);
    L.circleMarker(latLngs[0], {
      pane: 'tracks', radius: 3, color, opacity, fillColor: color, fillOpacity: opacity, weight: 1,
    }).addTo(group);
    // Rhumb direction on the Mercator plane is the same at every zoom level.
    const from = map.project(latLngs.at(-2), 6);
    const to = map.project(latLngs.at(-1), 6);
    const angle = Math.atan2(to.x - from.x, from.y - to.y) * 180 / Math.PI;
    const size = trackSizes[track.size];
    // Several silhouettes in formation for groups; the badge with the number stays upright.
    const scale = size.formation.length > 1 ? 0.62 : 1;
    const shapes = size.formation.map(([dx, dy]) => '<g transform="translate(' + (12 + dx) + ' ' + (12 + dy) + ') scale(' + scale
      + ') translate(-12 -12)">' + trackIcons[track.kind] + '</g>').join('');
    const badge = track.countLabel || (track.size === 'group' || track.size === 'mass' ? 'гр' : '');
    L.marker(latLngs.at(-1), {
      pane: 'tracks', keyboard: false, opacity, zIndexOffset: size.icon * 10,
      icon: L.divIcon({
        className: 'track-head track-' + track.size,
        html: '<svg viewBox="-6 -6 36 36" aria-hidden="true" style="transform:rotate(' + angle.toFixed(1) + 'deg);fill:'
          + color + ';color:' + color + '">' + shapes + '</svg>' + (badge ? '<b class="track-count" style="--color:' + color + '">' + badge + '</b>' : ''),
        iconSize: [size.icon, size.icon],
      }),
    }).addTo(group);
    group.bindTooltip(trackTitle(track) + ' · ' + startedAt(track.time), { sticky: true });
    group.bindPopup(() => trackPopup(track), { maxHeight: 260 });
    group.addTo(trackLayer);
    trackLayers.set(track.channel + '/' + track.postId, group);
  }
}

function bars(rows, total) {
  const box = element('div', 'bars');
  for (const { name, count, title } of rows) {
    const row = element('div', 'bar-row');
    row.title = title ?? name + ': ' + count;
    const track = element('span', 'bar-track');
    const fill = element('span', 'bar-fill');
    fill.style.width = (count ? Math.max(4, Math.round(count / total * 100)) : 0) + '%';
    track.append(fill);
    row.append(element('span', 'bar-name', name), track, element('span', 'bar-value', String(count)));
    box.append(row);
  }
  return box;
}

function topCounts(values, limit) {
  const counts = new Map();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || label(a[0]).localeCompare(label(b[0]), 'uk')).slice(0, limit);
}

// Summary of the last 3 hours of tracks: what flies, where to, which course dominates, when.
function trackAnalytics(rows) {
  const stats = rows.map(routeStats);
  const section = element('section', 'group analytics');
  section.append(element('h3', '', 'Аналітика маршрутів · ' + trackWindowLabel));
  const tiles = element('div', 'stat-tiles');
  const drones = rows.filter(track => track.kind === 'uav').length;
  const declared = rows.reduce((sum, track) => sum + (track.count ?? 0), 0);
  const groups = rows.filter(track => track.size === 'group' || track.size === 'mass').length;
  for (const [value, caption] of [
    [rows.length, 'маршрутів'],
    [drones + ' / ' + (rows.length - drones), 'БпЛА / ракети й реактивні'],
    [groups, 'груп і масованих прольотів'],
    [declared ? '≥ ' + declared : '—', 'одиниць названо в дописах'],
  ]) {
    const tile = element('div', 'stat-tile');
    tile.append(element('b', '', String(value)), element('small', '', caption));
    tiles.append(tile);
  }
  section.append(tiles);

  const x = stats.reduce((sum, stat) => sum + Math.sin(toRad(stat.course)), 0);
  const y = stats.reduce((sum, stat) => sum + Math.cos(toRad(stat.course)), 0);
  const agreement = Math.hypot(x, y) / stats.length;
  const mean = Math.round((Math.atan2(x, y) * 180 / Math.PI + 360) % 360) % 360;
  section.append(element('p', 'analytics-line', agreement > 0.5
    ? 'Переважний курс: ' + compassNames[sector(mean)] + ' (' + mean + '°)'
    : 'Курси різні, переважного напрямку немає'));
  const sectors = compassShort.map((name, index) => ({ name, count: stats.filter(stat => sector(stat.course) === index).length }))
    .filter(row => row.count);
  section.append(bars(sectors, rows.length));

  const targets = topCounts(stats.map(stat => stat.to), 5);
  if (targets.length) {
    section.append(element('p', 'analytics-line', 'Куди прямують (регіон кінцевої точки)'));
    section.append(bars(targets.map(([code, count]) => ({ name: label(code), count })), rows.length));
  }
  const origins = topCounts(stats.map(stat => stat.from), 3);
  if (origins.length) {
    section.append(element('p', 'analytics-line', 'Звідки: ' + origins.map(([code, count]) => label(code) + ' (' + count + ')').join(', ')));
  }

  // Six slots across the window, aligned to whole minutes of Kyiv time; the last one is still running.
  const slot = trackWindow / 6;
  const now = Math.ceil(Date.now() / slot) * slot;
  const slots = [5, 4, 3, 2, 1, 0].map(index => {
    const end = now - index * slot;
    const start = end - slot;
    const count = rows.filter(track => track.time > start && track.time <= end).length;
    return { name: 'з ' + time.format(start), count, title: time.format(start) + '–' + time.format(end) + ' (Київ): ' + count };
  });
  const bySize = Object.entries(trackSizes).map(([key, { name }]) => ({ name, count: rows.filter(track => track.size === key).length }))
    .filter(row => row.count);
  section.append(element('p', 'analytics-line', 'Розмір груп'));
  section.append(bars(bySize, rows.length));
  section.append(element('p', 'analytics-line', 'Активність по ' + slot / 60_000 + ' хв (Київ)'));
  section.append(bars(slots, Math.max(1, ...slots.map(slot => slot.count))));
  section.append(element('p', 'empty', 'Оцінка за текстами публічних каналів; пунктирні (приблизні) маршрути враховано.'));
  return section;
}

function focusTrack(key) {
  const group = trackLayers.get(key);
  if (!group) return;
  map.fitBounds(group.getBounds(), { maxZoom: 7, padding: [60, 60] });
  group.openPopup(group.getBounds().getCenter());
}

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
    // All times on the site are Kyiv time, for both sources.
    const zone = 'Київ';
    const clockTime = time;
    const clockDateTime = dateTime;
    clock.dataset.status = feed.status;
    clock.textContent = {
      loading: 'Завантаження',
      fresh: clockTime.format(feed.updated) + ' · ' + zone,
      stale: feed.updated ? 'Дані на ' + clockTime.format(feed.updated) + ' · ' + zone : 'Оновлення затримується',
      offline: 'Немає зв’язку',
    }[feed.status];
    clock.title = feed.updated ? 'Останні дані · ' + clockDateTime.format(feed.updated) + ' (' + zone + ')' : '';

    if (country !== 'ALL' && id !== country) continue;
    const codes = [...feed.entries.keys()].filter(code => !telegramUkraine.has(code));
    if (id === 'UA') codes.push(...telegramUkraine);
    const rows = codes.map(code => ({ code, ...regionState(code) }))
      .filter(row => row.entry)
      .sort((a, b) => priority[b.entry.kind] - priority[a.entry.kind] || label(a.code).localeCompare(label(b.code), 'uk'));
    activeCount += rows.length;
    hasFresh ||= feed.status === 'fresh' || rows.length > 0;
    groups.push({ id, rows, status: feed.status });
  }
  document.getElementById('total').textContent = hasFresh ? activeCount : '—';
  renderTracks();
  const trackRows = [...visibleTracks()].reverse();
  const signature = JSON.stringify([groups, trackRows.map(track => track.channel + '/' + track.postId),
    showTracks && country !== 'UA', minSize, allTracks().length, Math.floor(Date.now() / 300_000)]);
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
        const started = element('span', 'entry-time', startedAt(row.entry.since));
        started.title = dateTime.format(row.entry.since) + ' · Київ';
        button.append(started);
      }
      group.append(button);
    }
    list.append(group);
  }
  if (showTracks && country !== 'UA') {
    const group = element('section', 'group');
    group.append(element('h3', '', 'Рух БпЛА · ' + trackWindowLabel));
    const filters = element('div', 'size-filter');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', 'Розмір груп');
    for (const [size, name] of sizeFilters) {
      const chip = element('button', 'chip', name);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(size === minSize));
      chip.onclick = () => {
        minSize = size;
        localStorage.setItem('minTrackSize', size);
        map.closePopup();
        render();
      };
      filters.append(chip);
    }
    group.append(filters);
    const hidden = allTracks().length - trackRows.length;
    if (!trackRows.length) {
      group.append(element('p', 'empty', feeds.RU.status !== 'fresh' ? 'Актуальні дані джерела недоступні.'
        : hidden ? 'Немає маршрутів такого розміру; ще ' + hidden + ' менших приховано фільтром.'
          : 'За останню ' + (trackWindow === 3_600_000 ? 'годину' : trackWindowLabel) + ' канали не повідомляли напрямків руху.'));
    } else if (hidden) {
      group.append(element('p', 'empty', 'Приховано фільтром: ' + hidden + '.'));
    }
    for (const track of trackRows) {
      const button = element('button', 'alert-row');
      button.type = 'button';
      button.onclick = () => focusTrack(track.channel + '/' + track.postId);
      const line = element('span');
      line.append(element('b', '', trackTitle(track)), element('small', '', trackSummary(track)));
      const swatch = element('i', 'swatch track');
      swatch.style.setProperty('--status', trackColors[track.kind]);
      button.append(swatch, line);
      const at = element('span', 'entry-time', startedAt(track.time));
      at.title = dateTime.format(track.time) + ' · Київ';
      button.append(at);
      group.append(button);
    }
    list.append(group);
    if (trackRows.length) list.append(trackAnalytics(trackRows));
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
const tracksToggle = document.getElementById('tracks-toggle');
tracksToggle.onclick = () => {
  showTracks = !showTracks;
  tracksToggle.setAttribute('aria-pressed', String(showTracks));
  map.closePopup();
  render();
};
document.getElementById('sources-button').onclick = () => document.getElementById('sources').showModal();

function parseTime(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function update(id, updated, entries, stale = false, reports, tracks) {
  if (!updated) throw new Error('Missing source timestamp');
  if (stale || Date.now() - updated > maxFeedAge || updated < feeds[id].updated) {
    failure(id);
    return;
  }
  feeds[id] = { updated, entries, reports, tracks, status: 'fresh' };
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

const isLoopback = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const telegramEndpoint = isLoopback
  ? 'http://127.0.0.1:8787/alerts'
  : document.querySelector('meta[name="telegram-alerts"]').content;

function isRussianRegion(code) {
  return typeof code === 'string' && code.startsWith('RU-') && Object.hasOwn(russia, code.slice(3));
}

// Older Worker versions have no "tracks"; every field is checked before it reaches the map.
function readTracks(value) {
  if (!Array.isArray(value)) return [];
  const coordinate = (number, limit) => typeof number === 'number' && Math.abs(number) <= limit;
  return value.flatMap(track => {
    const time = parseTime(track?.time);
    if (!time || !Number.isSafeInteger(track.postId) || track.postId <= 0 || !Object.hasOwn(trackColors, track.kind)) return [];
    const channel = track.channel === undefined ? 'radarrussiia' : trackChannels.includes(track.channel) ? track.channel : null;
    if (!channel) return [];
    if (!Array.isArray(track.points) || track.points.length < 2) return [];
    const points = track.points.filter(point => coordinate(point?.lat, 90) && coordinate(point?.lon, 180)).map(point => ({
      lat: point.lat, lon: point.lon, approximate: point.approximate === true,
      region: typeof point.region === 'string' && (isRussianRegion(point.region) || Object.hasOwn(ukraine, point.region)) ? point.region : null,
      name: typeof point.name === 'string' ? point.name.slice(0, 80) : null,
    }));
    if (points.length !== track.points.length) return [];
    return [{
      postId: track.postId, channel, time, kind: track.kind, points,
      count: Number.isSafeInteger(track.count) && track.count > 0 ? track.count : null,
      countLabel: typeof track.countLabel === 'string' && /^[≥>]?\d{1,3}(?:–\d{1,3})?$/.test(track.countLabel) ? track.countLabel : null,
      // Older Worker versions send only "mass".
      size: Object.hasOwn(trackSizes, track.size) ? track.size : track.mass === true ? 'group' : 'single',
      // Channels that reported this same group; older Worker versions send none.
      sources: [{ channel, postId: track.postId }, ...(Array.isArray(track.sources) ? track.sources : [])
        .filter(source => trackChannels.includes(source?.channel) && Number.isSafeInteger(source.postId) && source.postId > 0)]
        .filter((source, i, all) => all.findIndex(other => other.channel === source.channel) === i).slice(0, 10),
      mass: track.mass === true, heading: track.heading === true,
      text: typeof track.text === 'string' ? track.text.slice(0, 300) : '',
    }];
  });
}

function parseRussia(body) {
  if (body.channel !== 'radarrussiia' || !Array.isArray(body.active) || !Array.isArray(body.reports)) {
    throw new Error('Invalid Telegram snapshot');
  }
  const entries = new Map();
  for (const alert of body.active) {
    if ((!isRussianRegion(alert.region) && !telegramUkraine.has(alert.region)) || !Object.hasOwn(priority, alert.state)) continue;
    entries.set(alert.region, {
      kind: alert.state, since: parseTime(alert.since), last: parseTime(alert.last),
      postId: Number.isSafeInteger(alert.postId) && alert.postId > 0 ? alert.postId : null,
    });
  }
  return {
    updated: parseTime(body.updated), entries,
    reports: new Set(body.reports.filter(isRussianRegion)), tracks: readTracks(body.tracks),
  };
}

// Older data than what is shown, or too old, is ignored; anything else is shown as delayed.
function keepStale(snapshot) {
  if (!snapshot.updated || snapshot.updated <= feeds.RU.updated || Date.now() - snapshot.updated > keptSnapshotAge) return false;
  feeds.RU = { ...snapshot, status: 'stale' };
  return true;
}

function restoreRussia() {
  try {
    const body = JSON.parse(localStorage.getItem('ruSnapshot'));
    if (body) keepStale(parseRussia(body));
  } catch {
    localStorage.removeItem('ruSnapshot');
  }
}

async function refreshRussia() {
  if (!telegramEndpoint) {
    failure('RU');
    return;
  }
  try {
    const body = await read(telegramEndpoint);
    const snapshot = parseRussia(body);
    if (snapshot.updated && snapshot.updated < feeds.RU.updated) throw new Error('Outdated Telegram snapshot');
    // The Worker answers with its last good data, marked stale, when Telegram does not respond.
    if (body.stale === true) {
      keepStale(snapshot);
      failure('RU');
      return;
    }
    update('RU', snapshot.updated, snapshot.entries, false, snapshot.reports, snapshot.tracks);
    if (feeds.RU.status === 'fresh') {
      try {
        localStorage.setItem('ruSnapshot', JSON.stringify(body));
      } catch {
        // Storage full or disabled: the map still works, only without the fallback.
      }
    }
  } catch {
    failure('RU');
  } finally {
    setTimeout(refreshRussia, 45_000);
  }
}

restoreRussia();
render();
refreshUkraine();
refreshRussia();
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
