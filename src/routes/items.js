const router = require('express').Router();
const db = require('../db');
const ah = require('../middleware/asyncHandler');

const CATEGORIES = ['top', 'bottom', 'shoes', 'outer'];
const COLS = 'id,name,category,color,style,photo,created';

const idOf = req => { const id = Number(req.params.id); return Number.isInteger(id) && id > 0 ? id : null; };

// Проверка и приведение полей. partial=true — для обновления: отсутствующие поля пропускаются.
function fields(b, partial) {
  const out = {};
  const has = k => !partial || k in b;
  if (has('name')) out.name = String(b.name || '').slice(0, 100);
  if (has('category')) {
    if (partial && !CATEGORIES.includes(b.category)) return { error: 'Некорректная категория' };
    out.category = CATEGORIES.includes(b.category) ? b.category : 'top';
  }
  if (has('color')) out.color = String(b.color || '').slice(0, 40);
  if (has('style')) out.style = String(b.style || '').slice(0, 200);
  if (has('photo')) {
    const photo = String(b.photo || '');
    if (photo && !/^data:image\//.test(photo)) return { error: 'Некорректное фото' };
    out.photo = photo;
  }
  return { out };
}

// Read: список и одна вещь
router.get('/', ah(async (req, res) => {
  res.json((await db.query(`SELECT ${COLS} FROM items WHERE user_id=$1 ORDER BY id DESC`, [req.userId])).rows);
}));

router.get('/:id', ah(async (req, res) => {
  const id = idOf(req);
  if (!id) return res.status(400).json({ error: 'Некорректный id' });
  const it = (await db.query(`SELECT ${COLS} FROM items WHERE id=$1 AND user_id=$2`, [id, req.userId])).rows[0];
  if (!it) return res.status(404).json({ error: 'Вещь не найдена' });
  res.json(it);
}));

// Create
router.post('/', ah(async (req, res) => {
  const { out, error } = fields(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  const r = await db.query(
    'INSERT INTO items(user_id,name,category,color,style,photo) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
    [req.userId, out.name, out.category, out.color, out.style, out.photo]);
  res.status(201).json({ id: r.rows[0].id, ...out });
}));

// Update: меняются только присланные поля (фото можно не слать)
router.put('/:id', ah(async (req, res) => {
  const id = idOf(req);
  if (!id) return res.status(400).json({ error: 'Некорректный id' });
  const { out, error } = fields(req.body || {}, true);
  if (error) return res.status(400).json({ error });
  const keys = Object.keys(out);
  if (!keys.length) return res.status(400).json({ error: 'Нечего обновлять' });
  const vals = keys.map(k => out[k]);
  const sets = keys.map((k, i) => `${k}=$${i + 1}`).join(', ');
  const r = await db.query(
    `UPDATE items SET ${sets} WHERE id=$${keys.length + 1} AND user_id=$${keys.length + 2} RETURNING ${COLS}`,
    [...vals, id, req.userId]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Вещь не найдена' });
  res.json(r.rows[0]);
}));

// Delete
router.delete('/:id', ah(async (req, res) => {
  const id = idOf(req);
  if (!id) return res.status(400).json({ error: 'Некорректный id' });
  const r = await db.query('DELETE FROM items WHERE id=$1 AND user_id=$2', [id, req.userId]);
  if (!r.rowCount) return res.status(404).json({ error: 'Вещь не найдена' });
  res.json({ ok: true });
}));

module.exports = router;
