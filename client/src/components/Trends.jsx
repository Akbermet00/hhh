import { useEffect, useState } from 'react';
import { api } from '../api.js';

const SRC = { live: 'Актуально: Gemini и поиск Google', ai: 'Подборка Gemini по его знаниям (поиск Google недоступен)' };

// Вкладка «Тренды». Первая загрузка происходит при первом открытии вкладки.
export default function Trends({ active }) {
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(query) {
    setBusy(true); setErr('');
    try { setData(await api('/trends?q=' + encodeURIComponent(query.trim()))); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (active && !data && !busy && !err) load(''); }, [active]); // eslint-disable-line

  return (
    <section>
      <h2>Что в тренде</h2>
      <div className="inline">
        <label>Поиск
          <input placeholder="джинсы, кроссовки, пальто" value={q} onChange={e => setQ(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !busy && load(q)} />
        </label>
        <button className="btn" disabled={busy} onClick={() => load(q)}>{busy ? '…' : 'Найти'}</button>
      </div>
      <p className="src">{data ? (SRC[data.source] || 'Резервный список (ИИ недоступен)') : ''}</p>
      <div className="err" role="alert">{err}</div>
      <div>
        {data && data.trends.map((t, i) => (
          <article className="trend" key={i}>
            <div>
              <h3>{t.name}</h3>
              {t.note && <p>{t.note}</p>}
              {t.tags.length > 0 && <div className="tags">{t.tags.join(' · ')}</div>}
              {t.brands && t.brands.length > 0 && (
                <div className="brands">
                  {t.brands.map((b, n) => <span key={n}>{n > 0 && ', '}<a href={b.url} target="_blank" rel="noopener">{b.name}</a></span>)}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
