const names = {
  AD: 'Адыгея', AL: 'Алтай', ALT: 'Алтайский край', AMU: 'Амурская область',
  ARK: 'Архангельская область', AST: 'Астраханская область', BA: 'Башкортостан',
  BEL: 'Белгородская область', BRY: 'Брянская область', BU: 'Бурятия',
  CE: 'Чечня', CHE: 'Челябинская область', CHU: 'Чукотский автономный округ',
  CU: 'Чувашия', DA: 'Дагестан', IN: 'Ингушетия', IRK: 'Иркутская область',
  IVA: 'Ивановская область', KAM: 'Камчатский край', KB: 'Кабардино-Балкария',
  KC: 'Карачаево-Черкесия', KDA: 'Краснодарский край', KEM: 'Кемеровская область',
  KGD: 'Калининградская область', KGN: 'Курганская область', KHA: 'Хабаровский край',
  KHM: 'Ханты-Мансийский автономный округ', KIR: 'Кировская область', KK: 'Хакасия',
  KL: 'Калмыкия', KLU: 'Калужская область', KO: 'Коми', KOS: 'Костромская область',
  KR: 'Карелия', KRS: 'Курская область', KYA: 'Красноярский край',
  LEN: 'Ленинградская область', LIP: 'Липецкая область', MAG: 'Магаданская область',
  ME: 'Марий Эл', MO: 'Мордовия', MOS: 'Московская область', MOW: 'Москва',
  MUR: 'Мурманская область', NEN: 'Ненецкий автономный округ', NGR: 'Новгородская область',
  NIZ: 'Нижегородская область', NVS: 'Новосибирская область', OMS: 'Омская область',
  ORE: 'Оренбургская область', ORL: 'Орловская область', PER: 'Пермский край',
  PNZ: 'Пензенская область', PRI: 'Приморский край', PSK: 'Псковская область',
  ROS: 'Ростовская область', RYA: 'Рязанская область', SA: 'Якутия',
  SAK: 'Сахалинская область', SAM: 'Самарская область', SAR: 'Саратовская область',
  SE: 'Северная Осетия-Алания', SMO: 'Смоленская область', SPE: 'Санкт-Петербург',
  STA: 'Ставропольский край', SVE: 'Свердловская область', TA: 'Татарстан',
  TAM: 'Тамбовская область', TOM: 'Томская область', TUL: 'Тульская область',
  TVE: 'Тверская область', TY: 'Тыва', TYU: 'Тюменская область', UD: 'Удмуртия',
  ULY: 'Ульяновская область', VGG: 'Волгоградская область', VLA: 'Владимирская область',
  VLG: 'Вологодская область', VOR: 'Воронежская область', YAN: 'Ямало-Ненецкий автономный округ',
  YAR: 'Ярославская область', YEV: 'Еврейская автономная область', ZAB: 'Забайкальский край',
};

function normalize(text) {
  return text.toLowerCase().replace(/[ё]/g, 'е').replace(/[–—]/g, '-')
    .replace(/[\u200b-\u200f\u2060-\u206f\ufe0f]/g, '')
    .replace(/^[^а-я\d]+|[^а-я\d]+$/gi, '').replace(/\s+/g, ' ');
}

const codes = new Map(Object.entries(names).map(([code, name]) => [normalize(name), 'RU-' + code]));
for (const [name, code] of Object.entries({
  'чеченская республика': 'CE', 'чувашская республика': 'CU',
  'удмуртская республика': 'UD', 'саха (якутия)': 'SA',
  'северная осетия - алания': 'SE', 'северная осетия': 'SE',
  'ханты-мансийский автономный округ - югра': 'KHM', 'хмао': 'KHM',
  'ямало-ненецкий ао': 'YAN', 'янао': 'YAN', 'ненецкий ао': 'NEN',
  'чукотский ао': 'CHU', 'еврейская ао': 'YEV', 'кемеровская область - кузбасс': 'KEM',
  'кузбасс': 'KEM', 'санкт петербург': 'SPE',
  'карачаево-черкесская республика': 'KC', 'кабардино-балкарская республика': 'KB',
  'республика северная осетия - алания': 'SE',
  'республика саха (якутия)': 'SA', 'москва и московская область': 'MOS',
})) codes.set(normalize(name), 'RU-' + code);

const statuses = new Map([
  ['опасность по бпла', 'uav'],
  ['внимание по бпла', 'uav'],
  ['внимание к налету бпла', 'uav'],
  ['фиксация бпла', 'uav'],
  ['фиксации бпла', 'uav'],
  ['фиксация групп бпла', 'uav'],
  ['фиксации групп бпла', 'uav'],
  ['работа пво по бпла', 'uav'],
  ['продолжается работа пво по бпла', 'uav'],
  ['фиксация реактивной цели в вашем направлении', 'missile'],
  ['опасность бпла', 'uav'],
  ['тревога по бпла', 'uav'],
  ['беспилотная опасность', 'uav'],
  ['ракетная опасность', 'missile'],
  ['авиационная опасность', 'air'],
  ['воздушная тревога', 'air'],
  ['отбой опасности по бпла', 'uav'],
  ['отбой опасности бпла', 'uav'],
  ['отбой внимания по бпла', 'uav'],
  ['отбой опасности и внимания по бпла', 'uav'],
  ['отбой опасности и внимания бпла', 'uav'],
  ['отбой тревоги по бпла', 'uav'],
  ['отбой беспилотной опасности', 'uav'],
  ['отбой ракетной опасности', 'missile'],
  ['отбой авиационной опасности', 'air'],
  ['отбой воздушной тревоги', 'air'],
]);

export const maxAlertAge = 24 * 60 * 60 * 1000;
const reportAge = 30 * 60 * 1000;
const excluded = new Set([
  'донецкая народная республика', 'днр', 'луганская народная республика', 'лнр',
  'запорожская область', 'херсонская область',
]);

function findRegion(name) {
  const region = name.replace(/^(?:республика|г\.?) /, '');
  if (region === 'крым' || region === 'автономная республика крым') return 'UA-43';
  if (region === 'севастополь') return 'UA-40';
  return codes.get(region);
}

// Short lines that name a district, a town or a remark ("Старорусский район",
// "Сочи и близлежащие", "Сохраняется") accompany the region line and are skipped.
// Longer unrecognised lines mean free text, so the whole post is ignored.
function isMinorLine(name) {
  return !/\d/.test(name) && name.split(' ').length <= 4;
}

function parseNotice(lines) {
  const regions = new Set();
  const unknown = [];
  let kind;
  let clear = false;
  let all = false;
  const setStatus = line => {
    const status = line.replace(/ по (?:всем )?ранее объявленным регионам$/, '');
    if (!statuses.has(status)) return false;
    if (kind) return null;
    kind = statuses.get(status);
    clear = status.startsWith('отбой ');
    all = clear && status !== line;
    return true;
  };
  for (const line of lines) {
    // One-line form: "Ростовская область, Волгоградская область - ракетная опасность".
    const inline = line.match(/^(.+?) - (.+)$/);
    let names = line;
    let found = setStatus(line);
    if (found === null) return null;
    if (!found && inline) {
      found = setStatus(inline[2]);
      if (found === null) return null;
      if (found) names = inline[1];
    } else if (found) continue;
    for (const name of names.split(',').map(part => part.trim())) {
      const code = findRegion(name);
      if (code) regions.add(code);
      else if (!excluded.has(name)) unknown.push(name);
    }
  }
  if (!kind || (!all && !regions.size)) return null;
  if (unknown.some(name => !isMinorLine(name))) return null;
  return { kind, clear, all, regions };
}

// "Отбой" notices from any channel: { time, kind, all, regions } for clearing drone tracks.
export function listClears(posts) {
  const clears = [];
  for (const post of posts) {
    const lines = post.text.split('\n').map(normalize).filter(Boolean);
    const signature = lines.findIndex(line => line.startsWith('радар ') || line.startsWith('наш канал'));
    if (signature >= 0) lines.splice(signature);
    const notice = parseNotice(lines);
    if (notice?.clear) clears.push({ time: post.time, kind: notice.kind, all: notice.all, regions: notice.regions });
  }
  return clears;
}

export function summarizeNotices(posts, now) {
  const states = new Map();
  const reports = new Set();
  const recent = posts.filter(post => Number.isInteger(post.id)
      && post.time >= now - maxAlertAge && post.time <= now + 60_000)
    .sort((a, b) => a.id - b.id);
  for (const post of recent) {
    const lines = post.text.split('\n').map(normalize).filter(Boolean);
    const signature = lines.findIndex(line => line.startsWith('радар ') || line.startsWith('наш канал'));
    if (signature >= 0) lines.splice(signature);
    if (post.time >= now - reportAge && lines.some(line => /^(?:еще )?сбити[ея] бпла$/.test(line))) {
      // Retain only the administrative region. Localities and other text stay out of the feed.
      for (const line of lines) {
        const region = findRegion(line);
        if (region?.startsWith('RU-')) reports.add(region);
      }
    }
    const notice = parseNotice(lines);
    if (!notice) continue;
    const at = new Date(post.time).toISOString();
    for (const code of notice.all ? states.keys() : notice.regions) {
      const threats = states.get(code) ?? new Map();
      if (notice.clear) {
        threats.delete(notice.kind);
        if (!threats.size) states.delete(code);
        continue;
      }
      threats.set(notice.kind, {
        since: threats.get(notice.kind)?.since ?? at,
        last: at,
        postId: post.id,
      });
      states.set(code, threats);
    }
  }
  const active = [...states].map(([region, threats]) => {
    const state = ['missile', 'air', 'uav'].find(kind => threats.has(kind));
    return { region, state, ...threats.get(state) };
  });
  return { active, reports: [...reports] };
}
