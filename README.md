# Мапа тривог

Цивільні оповіщення в Україні та Росії на інтерактивній мапі. Сайт працює з відкритими джерелами напряму з браузера.

## На телефоні

Відкрий [мапу](https://alerts-war2027.github.io/air-alert-map/) у Safari або Chrome й натисни **Встановити**. Після додавання мапу можна відкривати з домашнього екрана. Для оновлення тривог потрібен інтернет.

## Локальний запуск

У папці `air-alert-map` запустіть:

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory public
```

Відкрийте [127.0.0.1:4173](http://127.0.0.1:4173/).

Для стрічки Росії запустіть `npx wrangler dev --config telegram-worker/wrangler.jsonc --port 8787` у другому терміналі.

## GitHub Pages

Файли цієї папки мають лежати в корені GitHub-репозиторію. У налаштуваннях репозиторію **Settings → Pages → Source** виберіть **GitHub Actions**. Після цього запустіть workflow **GitHub Pages** або надішліть зміни до гілки `main`.

Серверна частина розгортається командою `npx wrangler deploy --config telegram-worker/wrangler.jsonc`. У метатезі `telegram-alerts` файлу `public/index.html` вкажіть HTTPS-адресу розгорнутого Worker із шляхом `/alerts`.

## Оновлення та покриття

- Україна перевіряється кожні 30 секунд через [Tryvoha.online](https://tryvoha.online/en/api) (CC BY 4.0). Мапа підсвічує райони, для яких джерело повідомляє про тривогу. Тривога в окремій громаді відображається в картці області. Це джерело не охоплює Крим і Севастополь.
- Для Росії Worker читає відкриту вебсторінку Telegram-каналу [@radarrussiia](https://t.me/radarrussiia). Сайт перевіряє оновлення кожні 45 секунд. Загроза БпЛА та ракетна небезпека обліковуються окремо. Тривога без повторного повідомлення зникає через чотири години. Повідомлення про збиття позначається блакитним контуром на рівні області на 30 хвилин.
- Статус і час джерела відображаються окремо для кожної країни, за Києвом. Відсутність повідомлення може означати прогалину в покритті. Для рішень щодо безпеки слід використовувати офіційні сигнали оповіщення.
- Межі регіонів взято з [geoBoundaries gbOpen ADM1](https://www.geoboundaries.org/api) ([OpenStreetMap](https://www.openstreetmap.org/copyright), Wambacher, ODbL 1.0). Крим і Севастополь показано в межах України. Берегові лінії та озера взято з [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). Сайт використовує [Leaflet](https://leafletjs.com/) за [ліцензією BSD 2-Clause](public/leaflet-LICENSE.txt).
- Межі 136 районів України взято з [Ukrainian GeoJSON Data](https://github.com/slawomirmatuszak/ukrainian_geodata) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Назви оновлено й зіставлено з ідентифікаторами Tryvoha.online.
