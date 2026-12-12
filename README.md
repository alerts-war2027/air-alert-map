# Мапа тривог

Цивільні оповіщення в Україні та Росії на інтерактивній мапі. Сайт працює з відкритими джерелами напряму з браузера.

## На телефоні

Відкрий [мапу](https://seriy2343.github.io/air-alert-map/) у Safari або Chrome й натисни **Встановити**. Після додавання мапу можна відкривати з домашнього екрана. Для оновлення тривог потрібен інтернет.

## Локальний запуск

У папці `air-alert-map` запустіть:

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory public
```

Відкрийте [127.0.0.1:4173](http://127.0.0.1:4173/).

## GitHub Pages

Файли цієї папки мають лежати в корені GitHub-репозиторію. У налаштуваннях репозиторію **Settings → Pages → Source** виберіть **GitHub Actions**. Після цього запустіть workflow **GitHub Pages** або надішліть зміни до гілки `main`.

## Оновлення та покриття

- Україна перевіряється кожні 30 секунд через [Tryvoha.online](https://tryvoha.online/en/api) (CC BY 4.0). Мапа підсвічує райони, для яких джерело повідомляє про тривогу. Тривога в окремій громаді відображається в картці області. Це джерело не охоплює Крим і Севастополь.
- Росія використовує потік подій [errata](https://pulse.errata.page/en/alerts/api/) (CC BY 4.0), який обробляє, зокрема, публічні повідомлення [@radarrussiia](https://t.me/radarrussiia). При розриві з’єднання сайт перевіряє API щохвилини. Мапа приховує записи, які джерело позначило застарілими, і показує посилання на канал, коли його можна визначити.
- Статус і час джерела відображаються окремо для кожної країни, за Києвом. Відсутність повідомлення може означати прогалину в покритті. Для рішень щодо безпеки слід використовувати офіційні сигнали оповіщення.
- Межі регіонів взято з [geoBoundaries gbOpen ADM1](https://www.geoboundaries.org/api) ([OpenStreetMap](https://www.openstreetmap.org/copyright), Wambacher, ODbL 1.0). Крим і Севастополь показано в межах України. Берегові лінії та озера взято з [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). Сайт використовує [Leaflet](https://leafletjs.com/) за [ліцензією BSD 2-Clause](public/leaflet-LICENSE.txt).
- Межі 136 районів України взято з [Ukrainian GeoJSON Data](https://github.com/slawomirmatuszak/ukrainian_geodata) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Назви оновлено й зіставлено з ідентифікаторами Tryvoha.online.
