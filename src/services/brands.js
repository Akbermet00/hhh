const dns = require('dns').promises;

const TIERS = ['mass', 'premium', 'designer'];

// Официальные сайты известных брендов (ключ — название в нижнем регистре)
const KNOWN = {
  'zara': 'zara.com', 'uniqlo': 'uniqlo.com', 'mango': 'mango.com', 'befree': 'befree.ru', 'h&m': 'hm.com',
  'bershka': 'bershka.com', 'stradivarius': 'stradivarius.com', 'pull&bear': 'pullandbear.com', 'weekday': 'weekday.com',
  'cos': 'cos.com', 'arket': 'arket.com', '& other stories': 'stories.com', '&other stories': 'stories.com',
  'massimo dutti': 'massimodutti.com', 'sandro': 'sandro-paris.com', 'maje': 'maje.com', 'reiss': 'reiss.com',
  'acne studios': 'acnestudios.com', 'the row': 'therow.com', 'jil sander': 'jilsander.com',
  'maison margiela': 'maisonmargiela.com', 'margiela': 'maisonmargiela.com', 'toteme': 'toteme.com', 'totême': 'toteme.com',
  'lemaire': 'lemaire.fr', 'celine': 'celine.com', 'céline': 'celine.com', 'prada': 'prada.com', 'gucci': 'gucci.com',
  'bottega veneta': 'bottegaveneta.com', 'loewe': 'loewe.com', 'khaite': 'khaite.com', 'max mara': 'maxmara.com',
  'saint laurent': 'ysl.com', 'balenciaga': 'balenciaga.com', 'dries van noten': 'driesvannoten.com',
  'ami paris': 'amiparis.com', 'a.p.c.': 'apc.fr', 'apc': 'apc.fr', 'issey miyake': 'isseymiyake.com',
  'comme des garçons': 'comme-des-garcons.com', 'comme des garcons': 'comme-des-garcons.com', 'moncler': 'moncler.com',
  'nike': 'nike.com', 'adidas': 'adidas.com', 'new balance': 'newbalance.com', 'levi\'s': 'levi.com', 'levis': 'levi.com',
  'the north face': 'thenorthface.com', 'carhartt wip': 'carhartt-wip.com', 'dr. martens': 'drmartens.com',
  'dr martens': 'drmartens.com', 'ralph lauren': 'ralphlauren.com', 'tommy hilfiger': 'tommy.com'
};

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const DOMAIN_RE = /^(?=.{4,60}$)([a-z0-9-]+\.)+[a-z]{2,}$/;
const cleanDomain = d => norm(d).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

// Домен из подсказки модели: принимаем только если он похож на домен и реально существует
async function resolveDomain(brand, hint) {
  const known = KNOWN[norm(brand)];
  if (known) return known;
  const d = cleanDomain(hint);
  if (!DOMAIN_RE.test(d)) return '';
  try { await dns.lookup(d); return d; } catch { return ''; }
}

// Ссылка «первый результат поиска Google по сайту бренда» (btnI = «мне повезёт»). Точный адрес товара без живого поиска
// неизвестен, поэтому ведём на лучший результат. Google может показать промежуточную страницу «Redirect Notice»
// с одной ссылкой на целевой сайт, это поведение самого Google.
const GENDER_EN = { female: 'women', male: 'men' };
const GENDER_RU = { female: 'женская', male: 'мужская' };
function brandUrl(brand, query, domain, gender) {
  const q = domain ? `site:${domain} ${query} ${GENDER_EN[gender] || ''}`.trim()
    : `${brand} ${GENDER_RU[gender] || ''} ${query} официальный сайт`.replace(/\s+/g, ' ');
  return 'https://www.google.com/search?btnI=1&q=' + encodeURIComponent(q);
}
const knownDomain = brand => KNOWN[norm(brand)] || '';

module.exports = { TIERS, resolveDomain, brandUrl, knownDomain };
