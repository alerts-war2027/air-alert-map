// Run: node --test telegram-worker/
// Samples are real @radarrussiia posts from 1–12 December 2026 (signature lines included where it matters).
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeNotices } from './alerts.mjs';

const now = Date.parse('2026-12-12T12:00:00Z');
const sig = '\n\n❗️Радар по всей России - @radarrussiia\n📲 Наш канал в МАХ - \nhttps://max.ru/join/radarrussiia';
let nextId = 1;
const post = (text, minutesAgo = 60) => ({ id: nextId++, time: now - minutesAgo * 60_000, text: text + sig });
const active = posts => Object.fromEntries(summarizeNotices(posts, now).active.map(a => [a.region, a.state]));

test('standard UAV and missile notices', () => {
  assert.deepEqual(active([
    post('Республика Татарстан\nРеспублика Марий Эл\nРеспублика Чувашия\nОпасность по БПЛА', 90),
    post('Орловская область\nЛипецкая область\nТульская область\n\nРакетная опасность.', 80),
  ]), { 'RU-TA': 'uav', 'RU-ME': 'uav', 'RU-CU': 'uav', 'RU-ORL': 'missile', 'RU-LIP': 'missile', 'RU-TUL': 'missile' });
});

test('"Внимание по БПЛА" and "Фиксация БПЛА" with district lines', () => {
  assert.deepEqual(active([
    post('Волгоградская область\nВнимание по БПЛА', 90),
    post('Парфинский район\nСтарорусский район\nНовгородская область\nФиксации БПЛА', 80),
    post('Холмский район\nПоддорский район\nСтарорусский район\nНовгородская область\nФиксации групп БПЛА', 70),
    post('Волгоград\nВолгоградская область\nФиксация реактивной цели в вашем направлении', 60),
  ]), { 'RU-VGG': 'missile', 'RU-NGR': 'uav' });
});

test('North Caucasus republics in official spelling', () => {
  assert.deepEqual(Object.keys(active([post('Карачаево-Черкесская Республика\nКабардино-Балкарская Республика\nРеспублика Северная Осетия — Алания\nРеспублика Ингушетия\nРеспублика Дагестан\nЧеченская Республика\nОпасность по БПЛА')])).sort(),
    ['RU-CE', 'RU-DA', 'RU-IN', 'RU-KB', 'RU-KC', 'RU-SE']);
});

test('towns "и близлежащие" and "Сохраняется" remarks are skipped', () => {
  assert.deepEqual(active([
    post('Бугульма и близлежащие\nАзнакаево и близлежащие\nРеспублика Татарстан\nОпасность по БПЛА', 90),
    post('Тульская область \nОпасность по БПЛА\nСохраняется', 80),
  ]), { 'RU-TA': 'uav', 'RU-TUL': 'uav' });
});

test('clear-all variants', () => {
  for (const clear of [
    'Отбой опасности и внимания по БПЛА по ранее объявленным регионам',
    'Отбой опасности и внимания БПЛА по ранее объявленным регионам',
    '⁣Отбой опасности БПЛА по всем ранее объявленным регионам.',
  ]) {
    assert.deepEqual(active([
      post('Ростовская область\nОпасность по БПЛА', 90),
      post('Краснодарский край\nРакетная опасность', 85),
      post(clear, 80),
    ]), { 'RU-KDA': 'missile' }, clear);
  }
});

test('one-line "регіони - статус" form', () => {
  assert.deepEqual(active([
    post('Ростовская область, Волгоградская область - ракетная опасность', 90),
    post('Краснодарский край\nРакетная опасность', 85),
    post('Краснодарский край, Ростовская область - отбой ракетной опасности', 80),
    post('НПЗ Омск и близлежащие, Омская область - внимание к налёту БПЛА. ', 70),
  ]), { 'RU-VGG': 'missile', 'RU-OMS': 'uav' });
});

test('regional signature is cut off', () => {
  assert.deepEqual(active([{ id: nextId++, time: now - 60_000,
    text: 'Омская область\nОпасность по БПЛА\n\n❗️Радар Омск и область - @radar_omskkk\n📲 Наш канал в МАХ - \nhttps://max.ru/join/radarrussiia' }]),
  { 'RU-OMS': 'uav' });
});

test('free text and unclear posts are ignored', () => {
  assert.deepEqual(active([
    post('За прошедшую ночь силами противовоздушной обороны было уничтожено 892 БПЛА над территориями Новгородской, Тверской областей.'),
    post('Мурманская область - внимание по БПЛА стороны Белого моря, Архангельской области. '),
    post('Немного восточнее Бронница, Новгородский район, Новгородская область - группа БПЛА в сторону Чудово'),
    post('Великий Новгород\nНовгородская область\nМеры безопасности'),
    post('Сочи и близлежащие \nСириус и близлежащие \nКраснодарский край \nОтбой опасности по БПЛА \nНа территории края опасность сохраняется'),
  ]), {});
});

test('Crimea is shown as Ukraine, not as a Russian region', () => {
  assert.deepEqual(active([post('Республика Крым\nБелгородская область\nОпасность по БПЛА')]), { 'UA-43': 'uav', 'RU-BEL': 'uav' });
});

test('shoot-down reports keep only the region', () => {
  const { reports } = summarizeNotices([post('Великий Новгород \nНовгородская область \nСбитие БПЛА', 10), post('Великий Новгород\nНовгородская область\nЕщё сбитие БПЛА', 5)], now);
  assert.deepEqual(reports, ['RU-NGR']);
});
