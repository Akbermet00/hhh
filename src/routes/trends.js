const router = require('express').Router();
const db = require('../db');
const ah = require('../middleware/asyncHandler');
const gemini = require('../services/gemini');
const { brandUrl, knownDomain } = require('../services/brands');
const FALLBACK = require('../services/trendsData');
const { trendsTtlMs } = require('../config');

const withLinks = (t, gender) => ({
  name: t.name, tags: t.tags || [], note: t.note || '',
  brands: (t.brands || []).map(String).slice(0, 4).map(b => ({ name: b, url: brandUrl(b, t.q || t.name, knownDomain(b), gender) }))
});

async function liveTrends(gender) {
  const key = 'trends:' + (gender || 'any');
  const row = (await db.query('SELECT value,created FROM cache WHERE key=$1', [key])).rows[0];
  if (row && Date.now() - Number(row.created) < trendsTtlMs) return JSON.parse(row.value);
  let source = 'live';

  const month = new Date().toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const data = await gemini.askJson([
    `Найди в интернете актуальные модные тренды в ${gender === 'male' ? 'мужской' : gender === 'female' ? 'женской' : ''} одежде и обуви на ${month}. ` +
    'Верни ТОЛЬКО JSON-массив из 10 объектов вида ' +
    '{"name":"название тренда","tags":["2-4 коротких тега"],"note":"одно предложение, почему это в тренде","brands":["3 реальных бренда: массовый, брендовый и дизайнерский, у которых есть такая вещь"],"q":"поисковый запрос для магазина на русском"}. ' +
    'Без пояснений вне JSON.'
  ], { search: true, onNoSearch: () => { source = 'ai'; } });
  const list = (Array.isArray(data) ? data : []).filter(t => t && t.name).slice(0, 12);
  if (!list.length) throw new Error('пустой ответ');
  const result = { source, list };
  await db.query(
    'INSERT INTO cache(key,value,created) VALUES($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, created=EXCLUDED.created',
    [key, JSON.stringify(result), Date.now()]);
  return result;
}

// GET /api/trends?q=джинсы — живые тренды (Gemini + Google Search), при сбое — резервный список
router.get('/', ah(async (req, res) => {
  const gender = ((await db.query('SELECT gender FROM users WHERE id=$1', [req.userId])).rows[0] || {}).gender || null;
  const q = String(req.query.q || '').toLowerCase().trim();
  let list, source;
  try {
    ({ list, source } = await liveTrends(gender));
  } catch (e) {
    console.warn('Тренды: резервный список (' + e.message + ')');
    list = FALLBACK; source = 'fallback';
  }
  let out = list.filter(t => !q || t.name.toLowerCase().includes(q) ||
    (t.tags || []).some(g => g.toLowerCase().includes(q) || q.includes(g.toLowerCase())));
  out = out.map(t => withLinks(t, gender));
  if (q && !out.length) out.push(withLinks({ name: q }, gender));
  res.json({ source, trends: out });
}));

module.exports = router;
