import { useState } from 'react';
import { api } from '../api.js';
import { shrink, useAction, Btn, Err } from '../util.jsx';

const List = ({ title, a }) => a && a.length ? <><h4>{title}</h4><ul>{a.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null;

// Вкладка «Оценка фото»: стилист разбирает образ на фотографии
export default function StylePhoto() {
  const [photo, setPhoto] = useState('');
  const [occasion, setOccasion] = useState('');
  const [res, setRes] = useState(null);
  const act = useAction();

  async function onFile(e) {
    const f = e.target.files[0];
    setPhoto('');
    if (!f) return;
    try { setPhoto(await shrink(f)); } catch (err) { act.setErr(err.message); }
  }
  const go = () => act.run(async () => {
    if (!photo) throw new Error('Сначала выберите фото');
    setRes(await api('/ai/style-photo', 'POST', { photo, occasion }));
  });

  return (
    <section>
      <h2>Оценка образа по фото</h2>
      <p className="lede">Сфотографируйтесь в образе. Стилист разберёт сочетание вещей и цветов, оценивается только одежда.</p>
      <div className="inline">
        <label className="file"><span>Выбрать фото</span><input type="file" accept="image/*" capture="environment" onChange={onFile} /></label>
        <label>Повод<input placeholder="необязательно" value={occasion} onChange={e => setOccasion(e.target.value)} /></label>
        <Btn busy={act.busy} onClick={go}>Оценить</Btn>
      </div>
      {photo && <img className="preview" src={photo} alt="Фото для оценки" />}
      <Err text={act.err} />
      <div>
        {res && (
          <div className="note">
            <p>{res.summary}</p>
            <List title="Удачно" a={res.good} />
            <List title="Что улучшить" a={res.improve} />
            <List title="Идеи и бренды" a={res.swap_ideas} />
          </div>
        )}
      </div>
    </section>
  );
}
