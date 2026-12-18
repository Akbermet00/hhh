// Разовый перенос данных из старой SQLite-базы (wardrobe.db) в PostgreSQL / Supabase.
// Запуск: node scripts/migrate-from-sqlite.js [путь/к/wardrobe.db]
// Безопасно запускать повторно: пользователи сопоставляются по email, вещи копируются
// только тем пользователям, у которых в Postgres ещё нет ни одной вещи.
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const db = require('../src/db');

const file = process.argv[2] || 'wardrobe.db';

async function main() {
  if (!fs.existsSync(file)) throw new Error('Файл SQLite не найден: ' + file);
  await db.init();
  const src = new DatabaseSync(file, { readOnly: true });
  const users = src.prepare('SELECT id,email,hash,gender,created FROM users ORDER BY id').all();
  let usersAdded = 0, itemsAdded = 0;

  for (const u of users) {
    let row = (await db.query('SELECT id FROM users WHERE email=$1', [u.email])).rows[0];
    if (!row) {
      row = (await db.query(
        'INSERT INTO users(email,hash,gender,verified,created) VALUES($1,$2,$3,true,$4) RETURNING id',
        [u.email, u.hash, u.gender || null, u.created ? u.created.replace(' ', 'T') + 'Z' : new Date()])).rows[0];
      usersAdded++;
    }
    const has = (await db.query('SELECT 1 FROM items WHERE user_id=$1 LIMIT 1', [row.id])).rows.length;
    if (has) continue;
    const items = src.prepare('SELECT name,category,color,style,photo,created FROM items WHERE user_id=? ORDER BY id').all(u.id);
    for (const it of items) {
      await db.query(
        'INSERT INTO items(user_id,name,category,color,style,photo,created) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [row.id, it.name, it.category, it.color, it.style || '', it.photo,
          it.created ? it.created.replace(' ', 'T') + 'Z' : new Date()]);
      itemsAdded++;
    }
  }
  src.close();
  console.log(`Готово: пользователей перенесено ${usersAdded} из ${users.length}, вещей перенесено ${itemsAdded}.`);
}

main()
  .catch(e => { console.error('Ошибка переноса:', e.message); process.exitCode = 1; })
  .finally(() => db.pool.end());
