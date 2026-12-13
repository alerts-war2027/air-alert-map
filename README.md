# Мапа тривог

Цивільні оповіщення в Україні та Росії на інтерактивній мапі. Сайт працює з відкритими джерелами напряму з браузера.

## На телефоні

Відкрий [мапу](https://alerts-war2027.github.io/air-alert-map/) у Safari або Chrome. Додати її на домашній екран можна через меню браузера. Для оновлення тривог потрібен інтернет.

## Локальний запуск

У папці `air-alert-map` запустіть:

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory public
```

Відкрийте [127.0.0.1:4173](http://127.0.0.1:4173/).

Для стрічки Росії запустіть `npx wrangler dev --config telegram-worker/wrangler.jsonc --port 8787` у другому терміналі.

## Перевірка розбору

Тести розбору дописів @radarrussiia (потрібен Node.js 20+):

```powershell
node --test telegram-worker/alerts.test.mjs telegram-worker/drones.test.mjs
```

## GitHub Pages

Файли цієї папки мають лежати в корені GitHub-репозиторію. У налаштуваннях репозиторію **Settings → Pages → Source** виберіть **GitHub Actions**. Після цього запустіть workflow **GitHub Pages** або надішліть зміни до гілки `main`.

Серверна частина розгортається командою `npx wrangler deploy --config telegram-worker/wrangler.jsonc`. У метатезі `telegram-alerts` файлу `public/index.html` вкажіть HTTPS-адресу розгорнутого Worker із шляхом `/alerts`.

## Оновлення та покриття

- Україна перевіряється кожні 30 секунд через [Tryvoha.online](https://tryvoha.online/en/api) (CC BY 4.0). Мапа підсвічує райони, для яких джерело повідомляє про тривогу. Тривога в окремій громаді відображається в картці області. Для Криму та Севастополя в українському шарі використовуються повідомлення [@radarrussiia](https://t.me/radarrussiia).
- Для Росії Worker читає відкриту вебсторінку Telegram-каналу [@radarrussiia](https://t.me/radarrussiia). Сайт перевіряє оновлення кожні 45 секунд. Загроза БпЛА та ракетна небезпека обліковуються окремо. Як загрозу БпЛА Worker враховує повідомлення «Опасность по БПЛА», «Внимание по БПЛА», «Фиксация БПЛА» і «Работа ПВО по БПЛА», як ракетну небезпеку — «Ракетная опасность» і «Фиксация реактивной цели». Рядки з районами й містами («Старорусский район», «Сочи и близлежащие») пропускаються, тривога ставиться на всю область. Пости зі зведеннями, новинами чи незрозумілим текстом ігноруються. Формулювання звірено з дописами каналу за 1–12 грудня 2026 року. Тривога без повторного повідомлення зникає через 24 години. Повідомлення про збиття позначається блакитним контуром на рівні області на 30 хвилин.
- **Рух БпЛА й ракет.** Worker додатково читає відкриті сторінки каналів, які публікують маршрути: @radarrussiia, [@locatorru](https://t.me/locatorru), [@vrv_radar](https://t.me/vrv_radar), [@radar_peterburg](https://t.me/radar_peterburg), [@radar_rostov](https://t.me/radar_rostov), [@radar_kaluga](https://t.me/radar_kaluga), [@Radar_Orel](https://t.me/Radar_Orel), [@radar_omskkk](https://t.me/radar_omskkk), [@radar_moscoww](https://t.me/radar_moscoww), [@radar_kras](https://t.me/radar_kras), [@radar_tgn](https://t.me/radar_tgn), [@radar_volgograd](https://t.me/radar_volgograd), [@radar_voronezh](https://t.me/radar_voronezh), [@radar_tver](https://t.me/radar_tver), [@radar_tuIa](https://t.me/radar_tuIa), канали мережі «Оповещения и тревоги» [@lpr1_Bryansk_alarm](https://t.me/lpr1_Bryansk_alarm), [@lpr1_Kursk_alarm](https://t.me/lpr1_Kursk_alarm), [@lpr1_Belgorod_alarm](https://t.me/lpr1_Belgorod_alarm), [@lpr1_Voronezh_alarm](https://t.me/lpr1_Voronezh_alarm), [@lpr1_Rostov_alarm](https://t.me/lpr1_Rostov_alarm), [@lpr1_Krasnodar_alarm](https://t.me/lpr1_Krasnodar_alarm) і [@RDFradar](https://t.me/RDFradar) для Підмосков'я (список — `trackChannels` у `telegram-worker/drones.mjs`). З дописів за останню годину (`trackAge` у drones.mjs і `trackWindow` в app.js; старші лінії бліднуть) з напрямком («в сторону…», «курсом на…», «на северо-запад», «в вашем направлении от…») будується лінія: де помітили → куди летять, з іконкою БпЛА, реактивного БпЛА чи ракети на кінці. Той самий політ з різних каналів зводиться в одну лінію лише коли збігаються тип, час (≤10 хв), початок і кінець (≤30 км) і кількість не суперечить («3 БПЛА» і «5 БПЛА» — дві групи); дописи одного каналу ніколи не зливаються. У лінії видно, скільки каналів її підтвердили, кількість дронів не сумується. Фільтр над списком показує лише маршрути від 2 дронів, групи 5+ або масовані. Маршрут малюється лише коли в дописі є напрямок або фіксація: «ракетная опасность … от Азовского моря» без курсу — це тривога регіону, не траса. Відбій загрози в регіоні маршруту (або «по всем ранее объявленным») прибирає його з мапи. Точки беруться з довідника 1 200 міст Росії ([russia-cities-data](https://www.npmjs.com/package/russia-cities-data), ISC; перебудувати — `telegram-worker/tools/build-places.mjs`), центрів регіонів і кількох морів; невідоме село замінюється центром регіону, такі лінії пунктирні. Кнопка ➶ вмикає й вимикає шар. Під списком тривог — аналітика маршрутів: кількість, переважний курс, регіони призначення й походження, активність по 10 хвилин за Києвом. Розбір звірено з дописами каналів за жовтень–грудень 2026 року; якщо канал недоступний, зникають лише його маршрути. Щоб Telegram не обмежував Worker, @radarrussiia дочитується лише до вже відомих дописів, інші канали перечитуються не частіше ніж раз на 2 хвилини (при збої беруться їхні дописи до 30 хв давності). Коли Telegram не відповідає, Worker віддає останній вдалий знімок з `stale: true`, а сайт показує його як «Дані на ЧЧ:ХХ» (браузер теж зберігає останній знімок до 6 годин), а не порожню мапу.
- Статус і час джерела відображаються окремо для кожної країни, за Києвом. Відсутність повідомлення може означати прогалину в покритті. Для рішень щодо безпеки слід використовувати офіційні сигнали оповіщення.
- Межі регіонів взято з [geoBoundaries gbOpen ADM1](https://www.geoboundaries.org/api) ([OpenStreetMap](https://www.openstreetmap.org/copyright), Wambacher, ODbL 1.0). Крим і Севастополь показано в межах України. Берегові лінії та озера взято з [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). Сайт використовує [Leaflet](https://leafletjs.com/) за [ліцензією BSD 2-Clause](public/leaflet-LICENSE.txt).
- Межі 136 районів України взято з [Ukrainian GeoJSON Data](https://github.com/slawomirmatuszak/ukrainian_geodata) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Назви оновлено й зіставлено з ідентифікаторами Tryvoha.online.
