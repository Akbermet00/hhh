const { GoogleGenAI } = require('@google/genai');
const { geminiKey, geminiModel, geminiFallbackModel } = require('./../config');

let client;
const enabled = () => !!geminiKey;
function ai() {
  if (!geminiKey) {
    const e = new Error('GEMINI_API_KEY не задан на сервере');
    e.status = 503; e.own = true;
    throw e;
  }
  return (client ||= new GoogleGenAI({ apiKey: geminiKey }));
}

// "data:image/jpeg;base64,XXXX" -> часть для Gemini
function imagePart(dataUrl) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) { const e = new Error('Некорректное фото'); e.status = 400; e.own = true; throw e; }
  return { inlineData: { mimeType: m[1], data: m[2] } };
}

function extractJson(text) {
  const t = (text || '').trim();
  const cands = [t, (t.match(/```(?:json)?\s*([\s\S]*?)```/) || [])[1], (t.match(/[\[{][\s\S]*[\]}]/) || [])[0]];
  for (const c of cands) {
    if (!c) continue;
    try { return JSON.parse(c); } catch { /* пробуем следующий вариант */ }
  }
  const e = new Error('Модель вернула неразборчивый ответ'); e.status = 502; e.own = true; throw e;
}

// Запрос с JSON-ответом. parts: строки и/или imagePart().
// search: с поиском Google; если квота поиска исчерпана — ответ по знаниям модели (onNoSearch вызывается).
async function askJson(parts, { search = false, onNoSearch } = {}) {
  const contents = parts.map(p => (typeof p === 'string' ? { text: p } : p));
  const once = (withSearch, model = geminiModel) => ai().models.generateContent({
    model, contents,
    config: withSearch ? { tools: [{ googleSearch: {} }] } : { responseMimeType: 'application/json' }
  });
  // Временная перегрузка модели (503) — до 3 попыток с паузой
  const call = async withSearch => {
    for (let i = 0; ; i++) {
      try { return await once(withSearch); }
      catch (err) {
        if (!/503|UNAVAILABLE|overloaded|high demand/i.test(err.message || '')) throw err;
        if (i >= 2) {                       // основная модель недоступна — одна попытка на запасной
          if (!geminiFallbackModel || geminiFallbackModel === geminiModel) throw err;
          console.warn('Основная модель перегружена, пробую ' + geminiFallbackModel);
          return await once(withSearch, geminiFallbackModel);
        }
        await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      }
    }
  };
  try {
    let r;
    try { r = await call(search); }
    catch (err) {
      if (!search || !/429|RESOURCE_EXHAUSTED|quota/i.test(err.message || '')) throw err;
      console.warn('Поиск Google недоступен (квота), отвечаю без поиска');
      if (onNoSearch) onNoSearch();
      r = await call(false);
    }
    return extractJson(r.text);
  } catch (err) {
    if (err.own) throw err;
    console.error('Gemini error:', err.message);
    const m = err.message || '';
    const e = new Error(
      /503|UNAVAILABLE|high demand/i.test(m) ? 'Gemini сейчас перегружен. Попробуйте ещё раз через минуту.' :
      /429|RESOURCE_EXHAUSTED|quota/i.test(m) ? 'Исчерпана квота Gemini. Попробуйте позже.' :
      /API key|API_KEY|PERMISSION_DENIED|401|403/i.test(m) ? 'Gemini отклонил ключ API. Проверьте GEMINI_API_KEY.' :
      'Не удалось получить ответ от Gemini.');
    e.status = 502;
    throw e;
  }
}

module.exports = { enabled, imagePart, askJson };
