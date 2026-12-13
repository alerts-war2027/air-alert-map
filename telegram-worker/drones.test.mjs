// Run: node --test telegram-worker/
// Samples are real @radarrussiia posts (October 2025 – December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrack, extractTracks, trackAge, readCount, dropCleared } from './drones.mjs';
import { listClears } from './alerts.mjs';

const route = text => parseTrack(text)?.points.map(point => point.name ?? '•');

test('town to town', () => {
  assert.deepEqual(route('Пролет группы БПЛА г. Котово, Волгоградская область, курсом в направлении Саратов'), ['Котово', 'Саратов']);
  assert.deepEqual(route('Плюсса, Псковская область - пролёты БПЛА в сторону Луга, Толмачёво, Ленинградская область и далее в тыл'), ['Плюсса', 'Луга']);
  assert.deepEqual(route('Шимск, Новгородская область \nПролёты БПЛА в сторону Сольцы и далее примерно на Луга, Ленинградская область'), ['Шимск', 'Сольцы', 'Луга']);
  assert.deepEqual(route('Пошехонье\nЯрославская область\nПролёт БПЛА на северо-запад\nПредварительно на г. Череповец\nВологодская область'), ['Пошехонье', 'Череповец']);
});

test('unknown village falls back to the region, which a named town of that region replaces', () => {
  assert.deepEqual(route('Шаблыкино, Орловская область - ещё 2 БПЛА теперь на запад в сторону Навля, Брянск.'), ['Орловская область', 'Брянск']);
  assert.deepEqual(route('Немного восточнее Бронница, Новгородский район, Новгородская область - группа БПЛА в сторону Чудово, возможно далее на Кириши, Ленинградская область'), ['Чудово', 'Кириши']);
  assert.deepEqual(route('Чёрное, Вагайский район, Тюменская область - группа БПЛА в сторону Омской области.'), ['Тюменская область', 'Омская область']);
  assert.ok(parseTrack('Чёрное, Вагайский район, Тюменская область - группа БПЛА в сторону Омской области.').points.every(point => point.approximate));
});

test('compass heading becomes a 70 km arrow', () => {
  const track = parseTrack('Устюженский район, Вологодская область \nФиксация группы БПЛА курс на восток-северо-восток');
  assert.equal(track.heading, true);
  assert.equal(track.points[0].name, 'Вологодская область');
  assert.ok(track.points[1].lon > track.points[0].lon && track.points[1].lat > track.points[0].lat);
  const north = parseTrack('Юхновский район\nКалужская область \nФиксация БПЛА на север/северо-запад');
  assert.equal(north.points[0].name, 'Юхнов (район)');
  assert.ok(north.points[1].lat > north.points[0].lat && north.points[1].lon < north.points[0].lon);
  assert.deepEqual(route('Сатка, Челябинская область - БПЛА со стороны Уфы на восток.'), ['Уфа', 'Сатка', '•']);
});

test('"в вашем направлении" with an origin', () => {
  assert.deepEqual(route('Чебоксары \nРеспублика чувашия \nОпасность по БПЛА \nФиксации БПЛА в вашем направлении от Нижегородской области'), ['Нижегородская область', 'Чебоксары']);
  assert.deepEqual(route('Усть-Луга\nКингисеппский район\nФиксации БПЛА в вашем направлении от акватории Финского залива\nМеры безопасности'), ['Фінська затока', 'Усть-Луга']);
  assert.deepEqual(route('Славянск-на-Кубани\nКраснодарский край\nФиксация от 2 БПЛА в вашем направлении с северо-запада'), ['•', 'Славянск-на-Кубани']);
});

test('districts, republics and chains', () => {
  assert.deepEqual(route('Окуловский район, Новгородская область \nЕщё фиксации БПЛА на северо-запад\nКурс примерно на Киришский район, Ленинградской области'), ['Окуловка (район)', 'Кириши (район)']);
  assert.deepEqual(route('Ильинка, Моргаушский район, Чувашская Республика - пролёты БПЛА по р.Волна в сторону Республики Татарстан, Удмуртской Республики'), ['Чувашская Республика', 'Республика Татарстан']);
  assert.deepEqual(route('Реактивные БПЛА «Пекло» ушли через Брянскую область в направлении Орловской области и на стыке с Курской областью и далее держат курс на Тульскую / Рязанскую области'), ['Брянская область', 'Орловская область', 'Тульская область']);
  assert.equal(parseTrack('Реактивные БПЛА «Пекло» ушли через Брянскую область в направлении Орловской области').kind, 'jet');
  assert.equal(parseTrack('Кикерино, Волосовский район, Ленинградская область - массовый пролёт БПЛА более 50 единиц в сторону Кингисеппского и Ломоносовского районов').count, 50);
});

test('posts without a usable direction are ignored', () => {
  for (const text of [
    'Краснодарский край\nРеспублика Адыгея\nОпасность по БПЛА',
    'Кириши \nЛенинградская область \nОт 30 до 60 БПЛА в вашем направлении \nМеры безопасности',
    'Ожидаем в течении нескольких часов массовый запуск БПЛА в направлении Московской, Тверской и Ленинградской областей.',
    'За прошедшую ночь силами противовоздушной обороны было уничтожено 14 БПЛА над территориями Брянской и Курской областей',
    '2 человека погибли после атаки БПЛА на Волгоградскую область.',
    'Фиксация ударных БПЛА со стороны Днепропетровской области в сторону ДНР, ЛНР и дальше на Ростовскую область.',
    'Малоразмерные воздушные шары движутся по ветру, сейчас направление ветра над Московской областью на север.',
  ]) assert.equal(parseTrack(text), null, text);
});

test('other channels: "в вашу сторону", lakes, their signatures', () => {
  assert.deepEqual(route('Моргауши, Чувашская Республика - от 3 БПЛА в направлении Республики Татарстан.  \n📡Локатор России - @locatorru'), ['Чувашская Республика', 'Республика Татарстан']);
  assert.deepEqual(route('Волосово, Ленинградская область - пролёт 2 БПЛА в сторону Кингисепп далее на Усть-Луга\n❗️Радар Питер и Ленинградская область - @radar_peterburg'), ['Волосово', 'Кингисепп', 'Усть-Луга']);
  assert.deepEqual(route('Таганрог, Таганрогский залив и далее в направлении Ростов на Дону, Ейск ракетная тревога'), ['Таганрог', 'Ростов-на-Дону']);
  assert.equal(parseTrack('Таганрог, Таганрогский залив и далее в направлении Ростов на Дону, Ейск ракетная тревога').kind, 'missile');
  assert.deepEqual(route('Жуковка, Брянская область - пролёты БПЛА в направлении примерно Калужской области.  \n📡Локатор России - @locatorru'), ['Жуковка', 'Калужская область']);
  assert.equal(parseTrack('Валуйки, Белгородская область - ещё от 4 БПЛА в вашу сторону.'), null);
  assert.equal(parseTrack('Противник осуществляется запуск БПЛА в направлении Брянской области.'), null);
});

test('the same route from several channels is kept once', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const text = 'Волосово, Ленинградская область - пролёт 2 БПЛА в сторону Кингисепп далее на Усть-Луга';
  const tracks = extractTracks([
    { channel: 'radar_peterburg', id: 50, time: now - 9 * 60_000, text },
    { channel: 'radarrussiia', id: 900, time: now - 10 * 60_000, text },
    { channel: 'locatorru', id: 70, time: now - 60 * 60_000, text },
  ], now);
  assert.deepEqual(tracks.map(track => track.channel), ['locatorru', 'radarrussiia']);
});

test('only posts of the last three hours become tracks; signature is cut', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const sig = '\n\n❗️Радар по всей России - @radarrussiia\n📲 Наш канал в МАХ - \nhttps://max.ru/join/radarrussiia';
  const tracks = extractTracks([
    { id: 2, time: now - 10 * 60_000, text: 'Пролет группы БПЛА г. Котово, Волгоградская область, курсом в направлении Саратов' + sig },
    { id: 1, time: now - trackAge - 60_000, text: 'Пролет группы БПЛА г. Котово, Волгоградская область, курсом в направлении Саратов' + sig },
  ], now);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].postId, 2);
  assert.equal(tracks[0].time, new Date(now - 10 * 60_000).toISOString());
  assert.ok(!tracks[0].text.includes('Радар'));
});

test('group size and count', () => {
  const size = text => { const { countLabel, size } = readCount(text.toLowerCase()); return [countLabel, size]; };
  assert.deepEqual(size('Кириши - От 30 до 60 БПЛА в вашем направлении'), ['30–60', 'mass']);
  assert.deepEqual(size('массовый пролёт БПЛА более 50 единиц'), ['>50', 'mass']);
  assert.deepEqual(size('пролёт 2 БПЛА в сторону Кингисепп'), ['2', 'several']);
  assert.deepEqual(size('от 4 БПЛА на север'), ['≥4', 'several']);
  assert.deepEqual(size('8 БПЛА, летящие на Сарапул'), ['8', 'group']);
  assert.deepEqual(size('Фиксация группы БПЛА курс на восток'), [null, 'group']);
  assert.deepEqual(size('Фиксации групп БПЛА в направлении'), [null, 'mass']);
  assert.deepEqual(size('2 ракеты ПКР летят курсом на Тулу'), ['2', 'several']);
  assert.deepEqual(size('единичные пролеты в сторону Ломоносов'), [null, 'single']);
  assert.deepEqual(size('пролёт БПЛА на север, удаление 12 км'), [null, 'single']);
});

test('a threat "from the side of" without a course is not a route', () => {
  for (const text of [
    'Южные районы Ростовская область\nКраснодарский край от Азовского моря и Ростовской области\n\nПовторно ракетная опасность',
    'Тамань, Волна, Темрюк, Анапа, Краснодарский край - опасность по БПЛА со стороны Азовского моря.',
    'Мурманская область - внимание по БПЛА стороны Белого моря, Архангельской области.',
    'Орловская область, Тульская область - опасность по БПЛА со стороны Курской области.',
    '🔴 Ростовская область: Ракетная опасность',
    'Ростовская область\nКраснодарский край\nРеспублика Адыгея\nРакетная опасность',
    'Краснодарский край - ракетная опасность!',
  ]) assert.equal(parseTrack(text), null, text);
  // A reported sighting or a named destination still is.
  assert.deepEqual(route('Таганрог, Таганрогский залив и далее в направлении Ростов на Дону, Ейск ракетная тревога'), ['Таганрог', 'Ростов-на-Дону']);
  assert.deepEqual(route('Новороссийск и близлежащие \nКраснодарский край\nФиксации от 4 БПЛА со стороны Азовского моря'), ['Азовське море', 'Новороссийск']);
});

test('"отбой" removes the tracks of that threat', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const at = minutes => now - minutes * 60_000;
  const posts = [
    { channel: 'radar_tgn', id: 1, time: at(60), text: 'Таганрог, Таганрогский залив и далее в направлении Ростов на Дону, Ейск ракетная тревога' },
    { channel: 'radarrussiia', id: 2, time: at(50), text: 'Пролет группы БПЛА г. Котово, Волгоградская область, курсом в направлении Саратов' },
    { channel: 'radarrussiia', id: 3, time: at(40), text: 'Плюсса, Псковская область - пролёты БПЛА в сторону Луга, Толмачёво, Ленинградская область' },
  ];
  const tracks = extractTracks(posts, now);
  assert.equal(tracks.length, 3);
  const left = clearText => dropCleared(tracks, listClears([{ id: 9, time: at(10), text: clearText }])).map(track => track.postId);
  assert.deepEqual(left('Ростовская область - отбой ракетной опасности!'), [2, 3]);
  assert.deepEqual(left('Краснодарский край\nОтбой ракетной опасности'), [1, 2, 3]);
  assert.deepEqual(left('Волгоградская область\nОтбой опасности по БПЛА'), [1, 3]);
  assert.deepEqual(left('Отбой опасности и внимания по БПЛА по ранее объявленным регионам'), [1]);
  // A clear posted before the track does not remove it.
  assert.equal(dropCleared(tracks, listClears([{ id: 9, time: at(70), text: 'Ростовская область - отбой ракетной опасности!' }])).length, 3);
});

test('"Оповещения и тревоги" and @RDFradar formats', () => {
  const route = text => parseTrack(text)?.points.map(point => point.name ?? '•');
  assert.deepEqual(route('Поныри Курская область и далее в направлении Орёл - Тульская область \n\nОпасность по БПЛА'),
    ['Курская область', 'Орёл', 'Тульская область']);
  assert.deepEqual(route('Хомутовский район Курская область опасность по БПЛА \n\nИ далее в направлении Железногорск, Рыльск, Льгов, возможно Курск, Курчатов \n\nИ далее на Орловскую область'),
    ['Курск', 'Железногорск', 'Орловская область']);
  // Districts named "… ГО" / "… МО" stand for their town.
  assert.deepEqual(route('МО Истра\nГ. Истра\nфиксация БПЛА и далее курсом на Солнечногорский ГО'), ['Истра', 'Солнечногорск (район)']);
  // A bracketed place after the destination only clarifies it; before it, it is the position.
  assert.deepEqual(route('Наро-Фоминский ГО (Васильчиново и ближайшие )  3 БПЛА юго-запада и далее на Кубинку и ближайшие (ГО Одинцово)'),
    ['Наро-Фоминск (район)', 'Кубинка']);
  assert.deepEqual(route('Наро-Фоминский ГО \n(Верея и ближайшие)\n4 БПЛА в вашем направлении с юго-запада'), ['•', 'Верея']);
  // A dash chain is the path.
  assert.deepEqual(route('Дмитровск Орловский в направлении Орёл - Тульская область - Москва БПЛА'), ['Дмитровск', 'Орёл', 'Тульская область', 'Москва']);
  assert.equal(parseTrack('Наш чат-бот для приема оперативной информации о пролётах БПЛА и ракет противника:\nt.me//LPR1_alarm_bot'), null);
  assert.equal(parseTrack('Курская область и близлежащие \nАвиационно ракетно бомбовая опасность'), null);
});

test('one group from several channels merges; separate groups stay separate', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const at = minutes => now - minutes * 60_000;
  const tracks = extractTracks([
    { id: 1, time: at(30), channel: 'lpr1_Kursk_alarm', text: 'Курская область и далее в направлении Орёл\nОпасность по 3 БПЛА' },
    { id: 2, time: at(27), channel: 'radarrussiia', text: 'Курская область - 3 БПЛА в сторону Орла' },
    { id: 3, time: at(25), channel: 'Radar_Orel', text: 'Курская область - БПЛА в сторону Орла' },
    // Another group on the same course: a different count.
    { id: 4, time: at(26), channel: 'radar_kaluga', text: 'Курская область - 5 БПЛА в сторону Орла' },
    // The same channel again: a second group or a new sighting, never folded away.
    { id: 5, time: at(24), channel: 'radarrussiia', text: 'Курская область - 3 БПЛА в сторону Орла' },
    // Another route.
    { id: 6, time: at(24), channel: 'radar_tgn', text: 'Курская область - БПЛА в сторону Брянска' },
  ], now);
  const orel = tracks.filter(track => track.points.at(-1).name === 'Орёл');
  assert.deepEqual(orel.map(track => [track.count, track.confirmations]), [[3, 3], [5, 1], [3, 1]]);
  assert.deepEqual(orel[0].sources.map(source => source.channel), ['lpr1_Kursk_alarm', 'radarrussiia', 'Radar_Orel']);
  assert.equal(tracks.find(track => track.points.at(-1).name === 'Брянск').confirmations, 1);
  // Too far apart in time: two flights.
  assert.equal(extractTracks([
    { id: 1, time: at(40), channel: 'radarrussiia', text: 'Курская область - БПЛА в сторону Орла' },
    { id: 2, time: at(20), channel: 'Radar_Orel', text: 'Курская область - БПЛА в сторону Орла' },
  ], now).length, 2);
});
