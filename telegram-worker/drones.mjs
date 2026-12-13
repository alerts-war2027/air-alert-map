// Drone tracks from public @radarrussiia posts such as
//   "Плюсса, Псковская область - пролёты БПЛА в сторону Луга, Толмачёво, Ленинградская область"
//   "Устюженский район, Вологодская область\nФиксация группы БПЛА курс на восток-северо-восток"
//   "Кострома\nКостромская область\nФиксации в вашем направлении от Ярославская область"
// Each such post becomes a short polyline: where the drones were seen and where they head.
// Only towns from a bundled gazetteer, region capitals and a few seas are used as points,
// so a village the gazetteer does not know falls back to its region (marked approximate).
import { cities, regions } from './places.mjs';

// How long a reported route stays on the map. Change here and `trackWindow` in public/app.js.
export const trackAge = 60 * 60 * 1000;
// Public channels whose posts follow the same "place - direction" style. @radarrussiia also
// feeds the alert states; the others only add tracks. Numbers are subscribers in December 2026.
export const trackChannels = [
  'radarrussiia', // Радар по всей России, ~ the main source
  'locatorru', // Локатор России, 242K
  'vrv_radar', // Радар ВРВ • Оповещения по тылу, 282K
  'radar_peterburg', // Радар Питер и Ленинградская область, 233K
  'radar_rostov', // Радар Р.О, 25K
  'radar_kaluga', // Радар Калуга, 42K
  'Radar_Orel', // Радар. Орёл и область, 3K
  'radar_omskkk', // Радар Омск и область, 34K
  'radar_moscoww', // Радар Москва, 526K: "ГО Подольск … группа до 12 БПЛА в вашем направлении от Калужской области"
  'radar_kras', // Радар Краснодар, 60K
  'radar_tgn', // Таганрог РАДАР, 5K
  'radar_volgograd', // Радар Волгоград, 96K
  'radar_voronezh', // Радар Воронеж, 60K
  'radar_tver', // Радар Тверь, 42K
  'radar_tuIa', // Радар Тула, 99K (the name has a capital i, not l)
  // "Оповещения и тревоги" network: "Поныри Курская область и далее в направлении Орёл - Тульская область".
  'lpr1_Bryansk_alarm', // Брянская область оповещения и тревоги, 46K
  'lpr1_Kursk_alarm', // Курская область, 25K
  'lpr1_Belgorod_alarm', // Белгородская область, 56K
  'lpr1_Voronezh_alarm', // Воронежская область, 12K
  'lpr1_Rostov_alarm', // Ростовская область, 52K
  'lpr1_Krasnodar_alarm', // Краснодарский край, 96K
  'RDFradar', // Московская область, 140K: "Наро-Фоминский ГО ... 3 БПЛА ... далее на Кубинку"
];
// These post rarely enough that one preview page (20 posts) covers the 3-hour window; it keeps the
// Worker under 50 subrequests: 10 pages of radarrussiia + 14 × 2 + 7 × 1 = 45.
export const onePageChannels = new Set(trackChannels.slice(-7));
const signature = /❗️?\s*Радар |❗️?\s*Подписаться|📲|📡/;
const headingKm = 70;

const norm = text => text.toLowerCase().replace(/ё/g, 'е').replace(/[–—]/g, '-');

const cityIndex = new Map();
for (const [name, lat, lon, region, population, forms] of cities) {
  for (const form of new Set([norm(name), ...(forms ? forms.split('|') : [])])) {
    const list = cityIndex.get(form) ?? [];
    list.push({ kind: 'city', name, lat, lon, region, population });
    cityIndex.set(form, list);
  }
}
const regionIndex = new Map();
const adjectiveIndex = new Map();
for (const [name, lat, lon, code, forms, adjectives] of regions) {
  const place = { kind: 'region', name, lat, lon, region: code };
  for (const form of forms.split('|')) if (form) regionIndex.set(form, place);
  for (const form of adjectives.split('|')) if (form) adjectiveIndex.set(form, place);
}
const areas = new Map(Object.entries({
  'азовского моря': ['Азовське море', 46.1, 36.9], 'азовское море': ['Азовське море', 46.1, 36.9],
  'таганрогского залива': ['Таганрозька затока', 47.1, 38.6],
  'черного моря': ['Чорне море', 43.6, 37.2], 'черное море': ['Чорне море', 43.6, 37.2], 'моря': null,
  'каспийского моря': ['Каспійське море', 42.6, 49.0], 'каспийское море': ['Каспійське море', 42.6, 49.0],
  'белого моря': ['Біле море', 65.5, 37.0], 'белое море': ['Біле море', 65.5, 37.0],
  'финского залива': ['Фінська затока', 59.85, 28.0], 'финский залив': ['Фінська затока', 59.85, 28.0],
  'таганрогский залив': ['Таганрозька затока', 47.1, 38.6], 'азовском море': ['Азовське море', 46.1, 36.9],
  'ладожского озера': ['Ладозьке озеро', 60.9, 31.5], 'ладожское озеро': ['Ладозьке озеро', 60.9, 31.5],
}));
// Frequent targets that are not towns in the gazetteer.
const extra = new Map(Object.entries({
  'усть-луга': ['Усть-Луга', 59.68, 28.4, 'RU-LEN'], 'усть-луги': ['Усть-Луга', 59.68, 28.4, 'RU-LEN'],
  'ломоносов': ['Ломоносов', 59.91, 29.77, 'RU-SPE'], 'ломоносова': ['Ломоносов', 59.91, 29.77, 'RU-SPE'],
  'шимск': ['Шимск', 58.21, 30.72, 'RU-NGR'],
  'троицк': ['Троицк', 55.48, 37.3, 'RU-MOW'], 'троицкий ао': ['Троицкий АО', 55.4, 37.15, 'RU-MOW'],
  'плюсса': ['Плюсса', 58.43, 29.36, 'RU-PSK'],
}));

const compass = { север: 0, 'северо-восток': 45, восток: 90, 'юго-восток': 135, юг: 180, 'юго-запад': 225, запад: 270, 'северо-запад': 315 };
const compassFrom = { севера: 0, 'северо-востока': 45, востока: 90, 'юго-востока': 135, юга: 180, 'юго-запада': 225, запада: 270, 'северо-запада': 315 };

function tokenize(text) {
  return [...text.matchAll(/[A-Za-zА-Яа-яЁё0-9]+(?:-[A-Za-zА-Яа-яЁё0-9]+)*|[.,;:!?\n\/«»"()]|\s-\s/g)]
    .map(match => {
      const raw = match[0] === '\n' ? '\n' : match[0].trim() || '-';
      return { raw, word: norm(raw), upper: /^[А-ЯЁ]/.test(raw) };
    });
}

function chooseCity(list, contextRegions) {
  return list.find(place => contextRegions.has(place.region))
    ?? list.reduce((best, place) => (place.population > best.population ? place : best));
}

// Longest place name starting at token i: up to 6 tokens ("Республика Северная Осетия - Алания").
function placeAt(tokens, i, contextRegions, allowAdjectives) {
  for (let length = Math.min(6, tokens.length - i); length >= 1; length--) {
    const slice = tokens.slice(i, i + length);
    if (slice.some(token => token.word === '\n' || token.word === ',' || token.word === '.')) continue;
    const key = slice.map(token => token.word).join(' ');
    const next = tokens[i + length]?.word ?? '';
    const area = areas.get(key);
    if (area) return { end: i + length, place: { kind: 'area', name: area[0], lat: area[1], lon: area[2] } };
    if (area === null) return { end: i + length, place: null };
    const region = regionIndex.get(key) ?? regionIndex.get(key.replace(/^республик[аиеу] /, ''));
    if (region) return { end: i + length, place: region };
    if (extra.has(key)) {
      const [name, lat, lon, code] = extra.get(key);
      return { end: i + length, place: { kind: 'city', name, lat, lon, region: code } };
    }
    const before = tokens[i - 1];
    const glued = before?.upper && !/^(го|мо|г|ао)$/.test(before.word) && !placeAt.known?.has(before.word);
    if (slice[0].upper && !glued && cityIndex.has(key) && !/^(район|района|районе|районов|го|округ|округа|область|области)$/.test(next)) {
      return { end: i + length, place: chooseCity(cityIndex.get(key), contextRegions) };
    }
    if (length === 1 && allowAdjectives && adjectiveIndex.has(key)) {
      return { end: i + 1, place: adjectiveIndex.get(key) };
    }
    // "Кингисеппский район", "Киришского района" → the town the district is named after.
    if (length === 1 && /^(район|района|районе|районов|районы|го|мо|округ|округа|округе)$/.test(next) || (length === 1 && next === 'и' && /(ского|ский)$/.test(key))) {
      const stem = key.replace(/(ского|скому|ским|ском|ский)$/, '');
      if (stem !== key && stem.length >= 4) {
        const hits = cities.filter(([name, , , code]) => (!contextRegions.size || contextRegions.has(code))
          && norm(name).startsWith(stem) && norm(name).length - stem.length <= 2);
        if (hits.length === 1) {
          const [name, lat, lon, code] = hits[0];
          return { end: /^(район|го|мо|округ)/.test(next) ? i + 2 : i + 1, place: { kind: 'district', name: name + ' (район)', lat, lon, region: code } };
        }
      }
    }
  }
  return null;
}

function readCompass(tokens, i, table) {
  const found = [];
  let j = i;
  while (j < tokens.length) {
    const word = tokens[j].word;
    if (Object.hasOwn(table, word)) {
      found.push(table[word]);
      j++;
    } else if (/^[а-яё]+-[а-яё]+-[а-яё]+$/.test(word)) { // "восток-северо-восток"
      const [first, ...rest] = word.split('-');
      const second = rest.join('-');
      if (!Object.hasOwn(table, first) || !Object.hasOwn(table, second)) break;
      found.push(table[first], table[second]);
      j++;
    } else if ((word === '/' || word === ',') && found.length && Object.hasOwn(table, tokens[j + 1]?.word)) {
      j++;
    } else break;
  }
  if (!found.length) return null;
  // Mean of neighbouring bearings: "север/северо-запад" → 337.5.
  const x = found.reduce((sum, b) => sum + Math.sin(b * Math.PI / 180), 0);
  const y = found.reduce((sum, b) => sum + Math.cos(b * Math.PI / 180), 0);
  if (Math.hypot(x, y) < 0.3 * found.length) return null;
  return { end: j, bearing: (Math.atan2(x, y) * 180 / Math.PI + 360) % 360 };
}

function offset(point, bearing, km) {
  const lat = point.lat * Math.PI / 180;
  const b = bearing * Math.PI / 180;
  return {
    lat: point.lat + km / 111.2 * Math.cos(b),
    lon: point.lon + km / (111.2 * Math.cos(lat)) * Math.sin(b),
  };
}

const filler = new Set(['г', 'го', 'мо', 'ао', '.', ':', 'примерно', 'ориентировочно', 'предварительно', 'порта', 'нпз', 'города', 'также', 'возможно', 'скорее', 'всего']);
const destMarkers = [
  ['в', 'сторону'], ['в', 'направлении'], ['по', 'направлению'], ['курсом', 'в', 'направлении'],
  ['курс', 'примерно', 'на'], ['курсом', 'на'], ['курс', 'на'], ['далее', 'примерно', 'на'], ['далее', 'на'],
  ['дальше', 'на'], ['летящие', 'на'], ['летят', 'на'], ['на'],
];
const stop = new Set(['.', '\n', ';', '!', '?', '-', 'далее', 'дальше', 'курс', 'курсом', 'возможно', 'с', 'со', 'от', 'на', 'в', 'по']);
const originMarkers = [['со', 'стороны'], ['стороны'], ['от'], ['с']];
const towardsUs = [['в', 'вашем', 'направлении'], ['по', 'вашему', 'направлению'], ['курс', 'на', 'вас'], ['к', 'вам'], ['в', 'вашу', 'сторону'], ['в', 'нашем', 'направлении'], ['в', 'нашу', 'сторону']];

function matchSeq(tokens, i, seq) {
  return seq.every((word, k) => tokens[i + k]?.word === word) ? i + seq.length : -1;
}

// How many: "2 БПЛА" → 2, "от 4 БПЛА" → ≥4, "от 30 до 60" → 30–60, "более 50 единиц" → >50.
// size: single (1), several (2–4), group (5–19 or "группа"), mass (20+, "массовый", "группы"/"групп").
export function readCount(lower) {
  let best = null;
  for (const match of lower.matchAll(/(от|более|свыше|не менее|ещ[её])?\s*(\d{1,3})\s*(?:до\s*(\d{1,3})\s*)?(?:ед\.?|единиц[аы]?|бпла|бплв|беспилотник[а-я]*|штук|ракет[а-я]*|пкр|дрон[а-я]*)(?![а-я])/g)) {
    const min = Number(match[2]);
    const max = match[3] ? Number(match[3]) : null;
    const prefix = match[1] ?? '';
    const value = max ?? min;
    if (min === 0 || value > 999) continue;
    const label = max ? min + '–' + max : /от|не менее/.test(prefix) ? '≥' + min : /более|свыше/.test(prefix) ? '>' + min : String(min);
    if (!best || value > best.count) best = { count: value, countLabel: label };
  }
  const groups = /групп[ыа]? (?:[а-я]+ )?бпла|групп бпла|массов|много/.test(lower) && !/группа бпла|группы бпла противника/.test(lower)
    ? /массов|групп бпла|много/.test(lower) ? 'mass' : 'group' : null;
  const group = /групп/.test(lower) ? 'group' : null;
  const single = /единичн|одиночн|1 бпла/.test(lower);
  // Plural "пролёты", "фиксации" without a number: more than one drone.
  const plural = !single && /пролеты|фиксации/.test(lower) ? 'several' : null;
  const fromCount = !best ? null : best.count >= 20 ? 'mass' : best.count >= 5 ? 'group' : best.count >= 2 ? 'several' : 'single';
  const order = ['single', 'several', 'group', 'mass'];
  const size = [fromCount ?? plural, groups, group, single ? 'single' : null, 'single']
    .filter(Boolean).reduce((a, b) => (order.indexOf(b) > order.indexOf(a) ? b : a));
  return { count: best?.count ?? null, countLabel: best?.countLabel ?? null, size };
}

export function parseTrack(text) {
  const body = text.split(signature)[0];
  const lower = norm(body);
  if (body.length > 450 || !/бпла|бплв|беспилот|ракет|пкр|цел[ьи]/.test(lower)) return null;
  if (/^(ожидаем|за прошедш|с \d|в результате)|уничтожен|погиб|шар/.test(lower.trim())) return null;
  const tokens = tokenize(body);
  const allowAdjectives = /област|кра[йяею]|округ/.test(lower);
  const contextRegions = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const found = placeAt(tokens, i, new Set(), allowAdjectives);
    if (found?.place?.kind === 'region') contextRegions.add(found.place.region);
  }

  const located = []; // places not inside a direction phrase
  const destinations = [];
  let origin = null;
  let originBearing = null;
  let heading = null;
  let towardsPosition = false;
  // "... далее на Кубинку (ГО Одинцово)": a bracketed place after a destination clarifies the destination,
  // it is not where the drones are. Before any destination ("Наро-Фоминский ГО (Верея)") it is the position.
  const bracketed = new Set();
  let depth = 0;
  for (let i = 0; i < tokens.length;) {
    if (tokens[i].word === '(') depth++;
    if (tokens[i].word === ')') depth = Math.max(0, depth - 1);
    const us = towardsUs.map(seq => matchSeq(tokens, i, seq)).find(end => end > 0);
    if (us) { towardsPosition = true; i = us; continue; }
    const originEnd = originMarkers.map(seq => matchSeq(tokens, i, seq)).find(end => end > 0);
    if (originEnd) {
      let j = originEnd;
      while (filler.has(tokens[j]?.word) || tokens[j]?.word === 'акватории') j++;
      const found = placeAt(tokens, j, contextRegions, allowAdjectives);
      // Bare "с" only for seas ("с Азовского моря"): "на стыке с Курской областью" is not an origin.
      const bare = tokens[i].word === 'с';
      if (found?.place && !origin && (!bare || found.place.kind === 'area')) { origin = found.place; i = found.end; continue; }
    }
    if (tokens[i].word === 'с' || tokens[i].word === 'со') {
      const from = readCompass(tokens, i + 1, compassFrom);
      if (from) { originBearing ??= from.bearing; i = from.end; continue; }
    }
    const destEnd = destMarkers.map(seq => matchSeq(tokens, i, seq)).find(end => end > 0);
    if (destEnd) {
      let j = destEnd;
      while (filler.has(tokens[j]?.word) || tokens[j]?.word === '\n') j++;
      const bearing = readCompass(tokens, j, compass);
      if (bearing) { heading ??= bearing.bearing; i = bearing.end; continue; }
      // The first known place of the list; unknown villages before it are skipped
      // ("в сторону Навля, Брянск", "в сторону примерно Ува, Удмуртская Республика").
      let found = null;
      for (let k = j; k < tokens.length && k < j + 8; k++) {
        if (stop.has(tokens[k].word)) break;
        found = placeAt(tokens, k, contextRegions, allowAdjectives);
        if (found?.place) break;
        found = null;
      }
      if (found?.place) {
        destinations.push(found.place);
        // Skip the rest of the list ("в сторону Луга, Толмачёво, Ленинградская область").
        i = found.end;
        if (tokens[i]?.word === '(') while (i < tokens.length && tokens[i].word !== ')') i++;
        while (i < tokens.length && (tokens[i].word === ',' || tokens[i].word === '/' || tokens[i].word === 'и' || tokens[i].word === '-')) {
          const more = placeAt(tokens, i + 1, contextRegions, allowAdjectives);
          if (!more) break;
          // "Брасово - Локоть - Брянск": a dash chain is the path itself, not alternatives.
          if (tokens[i].word === '-' && more.place) destinations.push(more.place);
          i = more.end;
        }
        continue;
      }
    }
    const found = placeAt(tokens, i, contextRegions, allowAdjectives);
    if (found) {
      if (found.place) {
        located.push(found.place);
        if (depth && destinations.length) bracketed.add(found.place);
      }
      i = found.end;
    } else i++;
  }

  // "Ракетная опасность ... от Азовского моря", "опасность по БПЛА со стороны X" name only the side the
  // threat comes from. Without a destination, a compass course or a reported sighting ("пролёт",
  // "фиксация", "летят") nothing actually moved, so no route is drawn: the region alert covers it.
  const sighted = /пролет|фиксац|летят|летит|летящ|идут|идет|пошл|прош(?:ел|ла|ли|ло)|движ|(?<![а-я])курс(?:ом)?(?![а-я])|в вашем направлении|в вашу сторону/.test(lower);
  if (!destinations.length && heading === null && !sighted) return null;
  const rank = { city: 0, district: 1, region: 2, area: 3 };
  const position = [...located].sort((a, b) => bracketed.has(a) - bracketed.has(b) || rank[a.kind] - rank[b.kind])[0] ?? null;
  const points = [];
  const push = (place, approximate = place.kind === 'region' || place.kind === 'area') => {
    const last = points.at(-1);
    const point = { name: place.name, lat: place.lat, lon: place.lon, region: place.region ?? null, approximate };
    // A region is anchored at its capital: "Омская область → Омск" is one point, keep the town.
    if (last && Math.abs(last.lat - place.lat) < 0.01 && Math.abs(last.lon - place.lon) < 0.01) {
      if (last.approximate && !approximate) points[points.length - 1] = point;
      return;
    }
    points.push(point);
  };
  const base = position ?? destinations[0];
  if (origin) push(origin);
  else if (originBearing !== null && base) push({ name: null, ...offset(base, originBearing, headingKm) }, true);
  // A whole region as the position adds nothing when a town of that region is named.
  const vague = position?.kind === 'region' && [origin, ...destinations].some(place => place?.region === position.region);
  if (position && !vague && (destinations.length || heading !== null || origin || originBearing !== null || towardsPosition)) push(position);
  for (const place of destinations) push(place);
  let headed = false;
  if (heading !== null && points.length === 1 && destinations.length) {
    // "на юго-восток в сторону Омска" from somewhere in the region: arrive from the opposite side.
    points.unshift({ name: null, ...offset(points[0], (heading + 180) % 360, headingKm), region: null, approximate: true });
  } else if (heading !== null && points.length && !destinations.length) {
    // A compass heading is drawn only when the post names no destination.
    push({ name: null, ...offset(points.at(-1), heading, headingKm) }, true);
    headed = true;
  }
  if (points.length < 2) return null;

  const { count, countLabel, size } = readCount(lower);
  return {
    kind: /реактивн/.test(lower) ? 'jet' : /ракет|пкр|нептун|фламинго|крылат/.test(lower) ? 'missile' : 'uav',
    count, countLabel, size,
    mass: size === 'group' || size === 'mass',
    heading: headed,
    points: points.map(({ name, lat, lon, region, approximate }) => ({
      name, lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000, region: region ?? null, approximate,
    })),
  };
}

// posts: [{ channel, id, time, text }]. Channels repost each other, so the same route seen within
// 20 minutes is kept once (the earliest post wins).
const distanceKm = (a, b) => {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const sizeRank = { single: 0, several: 1, group: 2, mass: 3 };
const mergeWindow = 10 * 60_000;
const mergeKm = 30;

// Drones often fly as several groups on the same course, so merging is strict: better two lines for one
// group than one line for two groups. A report joins a track only when
// - it comes from another channel (two posts of one channel are two groups or a new sighting),
// - it is of the same kind, within 10 minutes, with start and end each within 30 km,
// - the counts do not contradict: "3 БПЛА" and "5 БПЛА" are two groups; a report without a number fits any.
function sameFlight(track, report) {
  return track.kind === report.kind && Math.abs(track.at - report.at) <= mergeWindow
    && !track.sources.some(source => source.channel === report.channel)
    && (track.count == null || report.count == null || track.count === report.count)
    && distanceKm(track.points[0], report.points[0]) <= mergeKm
    && distanceKm(track.points.at(-1), report.points.at(-1)) <= mergeKm;
}

// Route precision: named towns beat region centres, so the most exact report draws the line.
const precision = track => track.points.filter(point => !point.approximate).length;

export function extractTracks(posts, now) {
  const tracks = [];
  for (const post of posts
    .filter(post => Number.isInteger(post.id) && post.time >= now - trackAge && post.time <= now + 60_000)
    .sort((a, b) => a.time - b.time || a.id - b.id)) {
    const parsed = parseTrack(post.text);
    if (!parsed) continue;
    const channel = post.channel ?? 'radarrussiia';
    const text = post.text.split(signature)[0].trim().slice(0, 300);
    const report = { at: post.time, channel, postId: post.id, ...parsed, text };
    const same = tracks.find(other => sameFlight(other, report));
    if (!same) {
      tracks.push({ ...report, sources: [{ channel, postId: post.id }] });
      continue;
    }
    // The same group from another channel: it confirms the route, it does not add drones.
    same.sources.push({ channel, postId: post.id });
    if (precision(report) > precision(same)) {
      Object.assign(same, { points: report.points, heading: report.heading, channel, postId: post.id, text });
    }
    // Counts are not summed: two channels reporting "3 БПЛА" saw the same three.
    if (same.count == null && report.count != null) Object.assign(same, { count: report.count, countLabel: report.countLabel });
    if (sizeRank[report.size] > sizeRank[same.size]) same.size = report.size;
    same.mass ||= report.mass;
    same.at = Math.max(same.at, report.at); // the latest sighting keeps it fresh
  }
  return tracks.map(({ at, ...track }) => ({ ...track, time: new Date(at).toISOString(), confirmations: track.sources.length }));
}

// A track ends when its threat is called off later: "Отбой ракетной опасности" in a region the
// track touches, or "по всем ранее объявленным регионам". Jets count as the missile threat.
export function dropCleared(tracks, clears) {
  return tracks.filter(track => {
    const time = Date.parse(track.time);
    const kind = track.kind === 'uav' ? 'uav' : 'missile';
    const regions = new Set(track.points.map(point => point.region).filter(Boolean));
    return !clears.some(clear => clear.time > time && (clear.kind === kind || (kind === 'missile' && clear.kind === 'air'))
      && (clear.all || [...clear.regions].some(code => regions.has(code))));
  });
}
