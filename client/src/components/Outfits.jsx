import { useState } from 'react';
import { api } from '../api.js';
import { CAT, useAction, Btn, Err } from '../util.jsx';

// Вкладка «Образы»: Gemini собирает образы из вещей гардероба
export default function Outfits({ items }) {
  const [occasion, setOccasion] = useState('');
  const [weather, setWeather] = useState('');
  const [outfits, setOutfits] = useState(null);
  const act = useAction();

  const go = () => act.run(async () => {
    const r = await api('/ai/outfit', 'POST', { occasion, weather });
    setOutfits(r.outfits);
  });
  const byId = new Map(items.map(i => [i.id, i]));

  return (
    <section>
      <h2>Образы из ваших вещей</h2>
      <div className="inline">
        <label>Повод<input placeholder="работа, свидание, прогулка" value={occasion} onChange={e => setOccasion(e.target.value)} /></label>
        <label>Погода<input placeholder="+5, дождь" value={weather} onChange={e => setWeather(e.target.value)} /></label>
        <Btn busy={act.busy} onClick={go}>Подобрать</Btn>
      </div>
      <Err text={act.err} />
      <div>
        {outfits && outfits.length === 0 && <p className="empty">Не удалось составить образы.</p>}
        {outfits && outfits.map((o, n) => (
          <article className="look" key={n}>
            <span className="no">Образ {String(n + 1).padStart(2, '0')}</span>
            <h3>{o.title}</h3>
            <div className="strip">
              {o.item_ids.map(id => byId.get(id)).filter(Boolean).map(i => (
                <figure key={i.id}><img src={i.photo} alt="" /><figcaption><span className="nm">{i.name || CAT[i.category]}</span></figcaption></figure>
              ))}
            </div>
            <p className="why">{o.why}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
