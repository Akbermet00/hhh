import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { CAT, TIER, useAction, Btn, Err } from '../util.jsx';

const TYPES = [['tops', 'Верх'], ['jeans', 'Джинсы'], ['trousers', 'Брюки'], ['skirts', 'Юбки и платья'],
  ['outer', 'Верхняя одежда'], ['shoes', 'Обувь'], ['bags', 'Сумки'], ['accessories', 'Аксессуары']];

// Вкладка «Что купить»: выбор вещей и типов, затем подборка покупок от Gemini
export default function Buy({ items, gender, selected, setSelected }) {
  const [types, setTypes] = useState(new Set());
  const [res, setRes] = useState(null);
  const act = useAction();

  // Юбки и платья мужчинам не предлагаются
  useEffect(() => {
    if (gender === 'male' && types.has('skirts')) { const t = new Set(types); t.delete('skirts'); setTypes(t); }
  }, [gender]); // eslint-disable-line

  const toggle = (set, setter, v) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); };
  const go = () => act.run(async () => {
    const body = {};
    if (selected.size) body.item_ids = [...selected];
    if (types.size) body.types = [...types];
    setRes(await api('/ai/recommend', 'POST', body));
  });
  const byId = new Map(items.map(i => [i.id, i]));

  return (
    <section>
      <h2>Что докупить</h2>
      <p className="lede">Подборка с учётом вашего гардероба и сезона: доступное, брендовое и дизайнерское.</p>

      <h3 className="grp">К каким вещам</h3>
      <div className="pickbar">
        <span id="pickSummary">{selected.size ? `Выбрано вещей: ${selected.size}` : 'Ничего не выбрано: подбор ко всему гардеробу'}</span>
        <button className="link" onClick={() => setSelected(new Set(items.map(i => i.id)))}>Выбрать все</button>
        <button className="link" onClick={() => setSelected(new Set())}>Сбросить</button>
      </div>
      <div className="picker">
        {items.length === 0 && <p className="empty">Сначала добавьте вещи в гардероб.</p>}
        {items.map(i => (
          <label className="pk" key={i.id}>
            <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggle(selected, setSelected, i.id)} />
            <img src={i.photo} alt="" /><span>{i.name || CAT[i.category]}</span>
          </label>
        ))}
      </div>

      <h3 className="grp">Что подбирать</h3>
      <div className="chips" role="group" aria-label="Типы одежды">
        {TYPES.filter(([k]) => !(gender === 'male' && k === 'skirts')).map(([k, l]) => (
          <button type="button" className="chip" key={k} aria-pressed={types.has(k)} onClick={() => toggle(types, setTypes, k)}>{l}</button>
        ))}
      </div>
      <p className="hint">{types.size ? '' : 'Ничего не выбрано: подойдут любые типы вещей.'}</p>
      <Btn id="rec" busy={act.busy} onClick={go}>Подобрать покупки</Btn>
      <Err text={act.err} />

      <div>
        {res && res.gaps && <p className="lede" style={{ marginTop: 22 }}>{res.gaps}</p>}
        {res && res.purchases.length === 0 && <p className="empty">Gemini не вернул рекомендаций. Попробуйте ещё раз.</p>}
        {res && res.purchases.map((p, n) => (
          <article className="buy" key={n}>
            <div>
              <span className={'tier ' + p.tier}>{TIER[p.tier] || ''}</span>
              <h3><a className="plink" href={p.url} target="_blank" rel="noopener">{p.name}</a></h3>
              {p.brand && <div className="brand">{p.brand} · сайт бренда ↗</div>}
              <p>{p.why}</p>
              {p.pair_ids.length > 0 && (
                <div className="pairs"><small>Сочетается с</small>
                  {p.pair_ids.map(id => byId.get(id)).filter(Boolean).map(i => <img key={i.id} src={i.photo} alt={i.name} title={i.name} />)}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
