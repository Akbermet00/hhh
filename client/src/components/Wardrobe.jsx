import { useRef, useState } from 'react';
import { api } from '../api.js';
import { CAT, shrink, useAction, Btn, Err } from '../util.jsx';

const EMPTY = { name: '', category: 'top', color: '', style: '' };

// Вкладка «Гардероб»: форма добавления/редактирования и список вещей
export default function Wardrobe({ items, setItems }) {
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState('');        // новое фото (пусто = не менялось)
  const [preview, setPreview] = useState('');    // что показывать в превью
  const [editingId, setEditingId] = useState(null);
  const fileRef = useRef(null), titleRef = useRef(null);
  const act = useAction();
  const set = k => e => setForm({ ...form, [k]: e.target.value });

  function reset() {
    setForm(EMPTY); setPhoto(''); setPreview(''); setEditingId(null); act.setErr('');
    if (fileRef.current) fileRef.current.value = '';
  }
  function startEdit(it) {
    setEditingId(it.id); setPhoto(''); setPreview(it.photo); act.setErr('');
    setForm({ name: it.name || '', category: it.category, color: it.color || '', style: it.style || '' });
    if (fileRef.current) fileRef.current.value = '';
    titleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function onFile(e) {
    const f = e.target.files[0];
    setPhoto('');
    if (!f) { if (!editingId) setPreview(''); return; }
    try { const s = await shrink(f); setPhoto(s); setPreview(s); }
    catch (err) { act.setErr(err.message); }
  }

  const detect = () => act.run(async () => {
    const src = photo || (editingId && items.find(i => i.id === editingId)?.photo);
    if (!src) throw new Error('Сначала выберите фото');
    const r = await api('/ai/analyze', 'POST', { photo: src });
    setForm({ name: r.name, category: r.category, color: r.color, style: r.style });
  });

  const save = () => act.run(async () => {
    const body = { ...form };
    if (editingId) {
      if (photo) body.photo = photo;                       // фото шлём, только если выбрали новое
      const it = await api('/items/' + editingId, 'PUT', body);
      setItems(items.map(i => (i.id === it.id ? it : i)));
    } else {
      if (!photo) throw new Error('Сначала выберите фото');
      body.photo = photo;
      const it = await api('/items', 'POST', body);
      setItems([it, ...items]);
    }
    reset();
  });

  async function remove(id) {
    try {
      await api('/items/' + id, 'DELETE');
      setItems(items.filter(i => i.id !== id));
      if (editingId === id) reset();
    } catch (e) { act.setErr(e.message); }
  }

  return (
    <section>
      <h2>Ваши вещи</h2>
      <h3 className="grp" id="formTitle" ref={titleRef}>{editingId ? 'Редактирование вещи' : 'Новая вещь'}</h3>
      <div className="form">
        <div className="drop">
          <label className="file"><span>Выбрать или снять фото</span>
            <input type="file" accept="image/*" capture="environment" ref={fileRef} onChange={onFile} />
          </label>
          {preview && <img className="preview" src={preview} alt="Выбранное фото" />}
        </div>
        <div className="fields">
          <Btn className="btn ghost" type="button" onClick={detect} busy={act.busy}>Определить по фото</Btn>
          <label>Название<input placeholder="например, льняная рубашка" value={form.name} onChange={set('name')} /></label>
          <label>Категория
            <select value={form.category} onChange={set('category')}>
              {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Цвет<input value={form.color} onChange={set('color')} /></label>
          <label>Стиль, материал, сезон<input value={form.style} onChange={set('style')} /></label>
          <Btn type="button" onClick={save} busy={act.busy}>{editingId ? 'Сохранить изменения' : 'Добавить в гардероб'}</Btn>
          {editingId && <button className="link" type="button" onClick={reset}>Отменить изменения</button>}
        </div>
      </div>
      <Err text={act.err} />
      <div className="items">
        {items.length === 0 && <p className="empty">Пока пусто. Добавьте первую вещь: загрузите фото.</p>}
        {items.map(i => (
          <figure key={i.id}>
            <img src={i.photo} alt={i.name} />
            <figcaption>
              <span className="nm">{i.name || 'Без названия'}</span>
              <span className="mt">{CAT[i.category] || i.category}{i.color ? ' · ' + i.color : ''}</span>
              {i.style && <span className="mt">{i.style}</span>}
              <span className="acts">
                <button className="link" onClick={() => startEdit(i)}>изменить</button>
                <button className="link" onClick={() => remove(i.id)}>убрать</button>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
