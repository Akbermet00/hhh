# Умный гардероб
Фото одежды → гардероб пользователя → образы от ИИ-стилиста, актуальные тренды и советы, что докупить.
ИИ: Google Gemini (анализ фото, подбор образов, поиск трендов через Google Search).

## Структура
    server.js                точка входа (Express)
    src/config.js            настройки и загрузка .env
    src/db.js                PostgreSQL (Supabase) через pg: users, items, cache
    db/schema.sql            схема БД (создаётся при старте, RLS включён)
    scripts/                 migrate-from-sqlite.js — разовый перенос из старой SQLite-базы
    src/middleware/auth.js   JWT в httpOnly-куке, отзыв сессий (token_version)
    src/routes/              auth, users, items, ai, trends
    src/services/            gemini, brands (ссылки на сайты брендов), mailer (Gmail/SMTP), twofa (TOTP), trendsData (резерв)
    client/                  фронтенд на React + Vite
      src/App.jsx            корень: сессия, вкладки, выбор пола
      src/components/        Auth, Wardrobe, Outfits, StylePhoto, Trends, Buy, Profile
      src/api.js, util.jsx   запросы к API, общие хуки и кнопки
      src/style.css          стили (редакторский дизайн)
    public/                  прежний интерфейс на чистом JS, запасной вариант: отдаётся, только если client/dist не собран

## Запуск (нужен Node 20+ и проект в Supabase)
    npm install
    cp .env.example .env     # вписать DATABASE_URL, GEMINI_API_KEY (https://aistudio.google.com/apikey)
    npm run build            # собирает React-клиент в client/dist
    npm start                # http://localhost:3000 (Express отдаёт и API, и собранный клиент)

Разработка фронтенда с горячей перезагрузкой: в одном терминале `npm start`, в другом `npm run dev:client`
(Vite на http://localhost:5173 проксирует /api на Express). После правок клиента для production снова `npm run build`.

## Развёртывание (Docker, Oracle Cloud)
`Dockerfile` (многоэтапная сборка React → Express), `docker-compose.yml` (приложение + Caddy с автоматическим HTTPS),
`Caddyfile`. Пошаговая инструкция для виртуальной машины Oracle Cloud: [DEPLOY.md](DEPLOY.md).
Локально: `docker compose up --build` (нужен заполненный `.env`), сайт на https://localhost.

## Подтверждение почты и вход (JWT)
Регистрация создаёт неподтверждённый аккаунт и отправляет письмо со ссылкой (действует 24 часа, одноразовая,
в базе хранится только SHA-256 токена). Войти можно только после подтверждения. Сессия — JWT в httpOnly-cookie (30 дней).
Письма уходят через Gmail: включите двухэтапную аутентификацию, создайте «Пароль приложения» в аккаунте Google и впишите
`GMAIL_USER` и `GMAIL_APP_PASSWORD` в `.env`; `APP_URL` — адрес сайта для ссылки в письме. Без этих переменных в
разработке письмо печатается в консоль сервера. Вход, регистрация и повторная отправка ограничены по частоте запросов.

## Двухфакторная аутентификация (2FA)
Включается во вкладке «Профиль»: QR-код сканируется в Google Authenticator, Microsoft Authenticator и подобных
(TOTP, 6 цифр, шаг 30 с). После подтверждения кодом выдаются 10 резервных кодов (показываются один раз).
Вход в два шага: `POST /api/auth/login` при включённой 2FA возвращает `{twofa:true, ticket}` без сессии,
затем `POST /api/auth/2fa {ticket, code}` (код из приложения или резервный) выдаёт JWT-сессию. Билет живёт 5 минут.
Секрет TOTP шифруется AES-256-GCM (ключ выводится из `JWT_SECRET`, поэтому **не меняйте `JWT_SECRET`** после
включения 2FA у пользователей), резервные коды хранятся хэшами и тратятся однократно, повтор кода из приложения
отклоняется. Отключение требует пароль и код.

## API (всё, кроме /api/auth и /api/health, требует входа)
- POST /api/auth/register | login | logout | resend, GET /api/auth/verify?token=, GET /api/auth/me
- Вещи (CRUD): GET /api/items, GET /api/items/:id, POST /api/items, PUT /api/items/:id (частичное обновление), DELETE /api/items/:id
- Профиль (CRUD): GET /api/users/me, PATCH /api/users/me (имя, пол), POST /api/users/me/password (смена пароля,
  остальные устройства выходят), DELETE /api/users/me (удаление аккаунта и всех вещей, нужен пароль)
- 2FA: POST /api/auth/2fa, POST /api/users/me/2fa/setup | enable | disable
- Все операции работают только с данными текущего пользователя; чужая вещь отвечает 404.
- GET/POST /api/items, DELETE /api/items/:id
- POST /api/ai/analyze {photo} — распознать вещь по фото
- POST /api/ai/outfit {occasion, weather} — образы из вашего гардероба
- POST /api/ai/style-photo {photo, occasion} — оценка образа по фото
- POST /api/ai/recommend — что докупить (гардероб + тренды)
- GET /api/trends?q= — тренды (кэш 12 ч; без ИИ — резервный список)

## Деплой
Render / Railway: build `npm install`, start `npm start`, переменные GEMINI_API_KEY, JWT_SECRET, NODE_ENV=production.
База данных в Supabase, постоянный диск не нужен: достаточно переменной DATABASE_URL.
