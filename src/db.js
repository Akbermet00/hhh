const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { databaseUrl, databaseSsl } = require('./config');

// PostgreSQL (Supabase). Для Supabase нужен SSL; локальный Postgres можно подключать с DATABASE_SSL=false.
const pool = new Pool({
  connectionString: databaseUrl,
  ssl: databaseSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on('error', e => console.error('Ошибка соединения с БД:', e.message));

const query = (text, params) => pool.query(text, params);

// Создаёт таблицы, если их ещё нет
async function init() {
  if (!databaseUrl) throw new Error('DATABASE_URL не задан. Возьмите строку подключения в Supabase: Project Settings → Database.');
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
}

module.exports = { query, init, pool };
