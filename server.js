const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { port, isProd } = require('./src/config');
const { requireAuth } = require('./src/middleware/auth');
const db = require('./src/db');

const app = express();
app.disable('x-powered-by');
// За обратным прокси (Caddy/nginx) нужен реальный IP клиента для ограничения запросов
app.set('trust proxy', isProd ? 1 : false);
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
// Фронтенд: собранный React-клиент (npm run build). Если он не собран, отдаётся прежний интерфейс из public/.
const clientDist = path.join(__dirname, 'client', 'dist');
app.use(express.static(require('fs').existsSync(clientDist) ? clientDist : path.join(__dirname, 'public')));

app.get('/api/health', (_, res) => res.json({ ok: true }));
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/users', requireAuth, require('./src/routes/users'));
app.use('/api/items', requireAuth, require('./src/routes/items'));
app.use('/api/ai', requireAuth, require('./src/routes/ai'));
app.use('/api/trends', requireAuth, require('./src/routes/trends'));

app.use('/api', (_, res) => res.status(404).json({ error: 'Не найдено' }));
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Файл слишком большой' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Внутренняя ошибка' });
});

db.init()
  .then(() => app.listen(port, () => console.log('Гардероб: http://localhost:' + port)))
  .catch(e => { console.error('Не удалось подключиться к базе данных:', e.message); process.exit(1); });
