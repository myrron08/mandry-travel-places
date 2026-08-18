# Мандри

Тестовое на Angular: трекер мест, куда хочу съездить.

Ищу локации по городу или геолокации, смотрю что интересного и кидаю в wishlist. Список хранится в `localStorage` — после обновления страницы остаётся, на сервер не уходит.

## Запуск

Нужны Node 18+ и npm. Ключи не нужны.

```bash
npm install
npm run dev
```

Фронт: http://localhost:4200  
API: http://localhost:3000

Прокси `/api` уже прописан в Angular.

Или двумя терминалами:

```bash
npm run dev --prefix backend
npm start --prefix frontend
```

Первый поиск может подождать несколько секунд — OSM просит не долбить их без паузы. Повтор того же запроса 10 минут идёт из кэша.

## Что есть

- Поиск по городу и ключевому слову, кнопка «Біля мене»
- Карточка места: тип, рейтинг, фото, заметки, адрес
- Wishlist с сердечком, только в браузере
- Кэш API на 10 минут

Бэкенд нужен, потому что Nominatim/Overpass из браузера упираются в CORS и хотят User-Agent.

В задании как пример был Foursquare. На бесплатном Places API фото, tips и рейтинг сейчас в premium, поэтому взял OSM + Wikipedia. Без регистрации.

Рейтинг не Tripadvisor — оценка из OSM и полноты описания.

## Тесты

```bash
npm test --prefix backend
```

Wishlist (если есть Chrome):

```bash
npm test --prefix frontend -- --watch=false --browsers=ChromeHeadless
```

## Структура

```
backend/   Express, кэш, Overpass / Nominatim / Wikipedia
frontend/  Angular
```

Dmitry Myronenko
