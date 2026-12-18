const router = require('express').Router();
const db = require('../db');
const gemini = require('../services/gemini');
const { TIERS, resolveDomain, brandUrl } = require('../services/brands');

const CATS = ['top', 'bottom', 'shoes', 'outer'];
const text = (v, n = 200) => String(v || '').slice(0, n);
const WHO = { female: 'женщина', male: 'мужчина' };
const genderOf = async uid => ((await db.query('SELECT gender FROM users WHERE id=$1', [uid])).rows[0] || {}).gender || null;
const whoLine = g => (g ? `Пользователь — ${WHO[g]}: подбирай ${g === 'male' ? 'мужскую' : 'женскую'} одежду. ` : '');
const wardrobe = async uid => (await db.query('SELECT id,name,category,color,style FROM items WHERE user_id=$1', [uid])).rows;

// Распознать вещь по фото -> поля для формы
router.post('/analyze', async (req, res, next) => {
  try {
    const r = await gemini.askJson([
      gemini.imagePart(req.body.photo),
      'Это фото одной вещи одежды или обуви. Верни JSON: ' +
      '{"name":"короткое название по-русски","category":"top|bottom|shoes|outer","color":"основной цвет по-русски одним словом","style":"2-4 слова: стиль, материал, сезон"}'
    ]);
    res.json({
      name: text(r.name, 100),
      category: CATS.includes(r.category) ? r.category : 'top',
      color: text(r.color, 40),
      style: text(r.style)
    });
  } catch (e) { next(e); }
});

// Собрать образы из вещей пользователя
router.post('/outfit', async (req, res, next) => {
  try {
    const items = await wardrobe(req.userId);
    if (items.length < 2) return res.status(400).json({ error: 'Добавьте в гардероб хотя бы 2 вещи' });
    const r = await gemini.askJson([
      `Ты стилист. ${whoLine(await genderOf(req.userId))}Повод: ${text(req.body.occasion, 100) || 'на каждый день'}. Погода: ${text(req.body.weather, 100) || 'не указана'}.\n` +
      `Гардероб пользователя (JSON): ${JSON.stringify(items)}\n` +
      'Составь 3 разных образа ТОЛЬКО из этих вещей (используй их id). Образ: минимум верх и низ, обувь и верхняя одежда если есть и уместны. ' +
      'Верни JSON: {"outfits":[{"title":"название","item_ids":[id,...],"why":"1-2 предложения, почему это сочетается"}]}'
    ]);
    const byId = new Map(items.map(i => [i.id, i]));
    const outfits = (r.outfits || []).map(o => ({
      title: text(o.title, 100), why: text(o.why, 400),
      item_ids: (o.item_ids || []).map(Number).filter(id => byId.has(id))
    })).filter(o => o.item_ids.length);
    res.json({ outfits });
  } catch (e) { next(e); }
});

// Фото пользователя в образе (или набор вещей) -> оценка и советы по стилю
router.post('/style-photo', async (req, res, next) => {
  try {
    const r = await gemini.askJson([
      gemini.imagePart(req.body.photo),
      `Ты стилист. ${whoLine(await genderOf(req.userId))}На фото образ. Повод: ${text(req.body.occasion, 100) || 'на каждый день'}. ` +
      'Оцени сочетание вещей, цветов и посадку, дай конкретные улучшения. Не оценивай внешность и тело человека, только одежду. ' +
      'Верни JSON: {"summary":"общая оценка 1-2 предложения","good":["что удачно"],"improve":["что изменить"],"swap_ideas":["идеи замены/добавления вещей; для каждой назови реальные бренды: один доступный и один дизайнерский"]}'
    ]);
    res.json({
      summary: text(r.summary, 500),
      good: (r.good || []).map(s => text(s)).slice(0, 6),
      improve: (r.improve || []).map(s => text(s)).slice(0, 6),
      swap_ideas: (r.swap_ideas || []).map(s => text(s)).slice(0, 6)
    });
  } catch (e) { next(e); }
});

// Типы вещей, которые пользователь может выбрать в фильтре
const TYPES = {
  tops: 'верх (футболки, рубашки, свитера, трикотаж)',
  jeans: 'джинсы',
  trousers: 'брюки',
  skirts: 'юбки и платья',
  outer: 'верхняя одежда (пальто, куртки, пиджаки)',
  shoes: 'обувь',
  bags: 'сумки',
  accessories: 'аксессуары (шарфы, ремни, шапки, украшения, очки)'
};

// Что докупить: масс-маркет, брендовое (premium) и дизайнерское
// body: { item_ids?: number[] — только к этим вещам, types?: string[] — только эти типы вещей }
router.post('/recommend', async (req, res, next) => {
  try {
    let items = await wardrobe(req.userId);
    const ids = Array.isArray(req.body.item_ids) && req.body.item_ids.length ? req.body.item_ids.map(Number) : null;
    if (ids) {
      items = items.filter(i => ids.includes(i.id));
      if (!items.length) return res.status(400).json({ error: 'Выбранные вещи не найдены' });
    }
    const gender = await genderOf(req.userId);
    const types = (Array.isArray(req.body.types) ? req.body.types : []).filter(t => TYPES[t] && !(gender === 'male' && t === 'skirts'));
    const month = new Date().toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const r = await gemini.askJson([
      `Ты стилист. ${whoLine(gender)}Сейчас ${month}. Учитывая актуальные тренды и гардероб пользователя, ` +
      'посоветуй, какие вещи докупить, чтобы расширить число сочетаний.' +
      (ids ? ' Подбирай ТОЛЬКО то, что хорошо сочетается с перечисленными вещами, остальной гардероб не учитывай.' : '') +
      (types.length ? ` Предлагай ТОЛЬКО эти типы вещей: ${types.map(t => TYPES[t]).join('; ')}. Другие типы не предлагай.` : '') +
      `\nГардероб (JSON): ${JSON.stringify(items)}\n` +
      'Верни ТОЛЬКО JSON: {"gaps":"1-2 предложения, чего не хватает","purchases":[{"name":"вещь","tier":"mass|premium|designer",' +
      `"type":"один из ключей: ${Object.keys(TYPES).join('|')}",` + '"brand":"конкретный бренд","brand_domain":"домен официального сайта бренда, например zara.com","why":"почему и с чем носить из имеющегося","pair_ids":[id вещей из списка, с которыми это сочетается],' +
      '"q":"короткое название вещи для поиска на сайте бренда"}]}. ' +
      'Ровно 6 покупок: 2 mass (доступные: Zara, Uniqlo, Mango, Befree и т.п.), 2 premium (брендовые: COS, Massimo Dutti, Arket, Sandro, Reiss и т.п.), ' +
      '2 designer (дизайнерские: Acne Studios, The Row, Jil Sander, Maison Margiela, Toteme, Lemaire и т.п.). ' +
      'Называй только реально существующие бренды и типы вещей, не выдумывай названия моделей и цены.'
    ], { search: true });
    const purchases = await Promise.all((r.purchases || []).filter(p => !types.length || types.includes(p.type)).slice(0, 8).map(async p => {
      const tier = TIERS.includes(p.tier) ? p.tier : 'mass';
      const brand = text(p.brand, 60);
      const name = text(p.name, 100);
      const pair_ids = (p.pair_ids || []).map(Number).filter(id => items.some(i => i.id === id)).slice(0, 4);
      const domain = await resolveDomain(brand, p.brand_domain);
      return { name, brand, tier, why: text(p.why, 400), pair_ids, url: brandUrl(brand, text(p.q, 100) || name, domain, gender) };
    }));
    const order = { mass: 0, premium: 1, designer: 2 };
    purchases.sort((a, b) => order[a.tier] - order[b.tier]);
    res.json({ gaps: text(r.gaps, 500), purchases });
  } catch (e) { next(e); }
});

module.exports = router;
