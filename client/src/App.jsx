import { useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api.js';
import { GENDER_LABEL } from './util.jsx';
import Auth from './components/Auth.jsx';
import Wardrobe from './components/Wardrobe.jsx';
import Outfits from './components/Outfits.jsx';
import StylePhoto from './components/StylePhoto.jsx';
import Trends from './components/Trends.jsx';
import Buy from './components/Buy.jsx';
import Profile from './components/Profile.jsx';

const TABS = [['w', 'Гардероб'], ['o', 'Образы'], ['s', 'Оценка фото'], ['t', 'Тренды'], ['b', 'Что купить'], ['p', 'Профиль']];

// Пользователь вернулся по ссылке из письма: /?verified=1 или /?verified=0
function readVerifyBanner() {
  const v = new URLSearchParams(location.search).get('verified');
  if (v === null) return null;
  history.replaceState(null, '', location.pathname);
  return v === '1'
    ? { text: 'Email подтверждён. Теперь можно войти.' }
    : { text: 'Ссылка недействительна или устарела. Войдите и запросите новое письмо.', bad: true };
}

export default function App() {
  const [user, setUser] = useState(undefined);       // undefined = проверяем сессию, null = не вошли
  const [banner, setBanner] = useState(readVerifyBanner);
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [tab, setTab] = useState('w');
  const [askGender, setAskGender] = useState(false); // ручная смена пола из шапки
  const [gateErr, setGateErr] = useState('');

  // Сессия отозвана или истекла: возвращаемся на экран входа
  useEffect(() => { setUnauthorizedHandler(() => { setUser(null); setItems([]); }); }, []);
  useEffect(() => { api('/auth/me').then(setUser, () => setUser(null)); }, []);
  useEffect(() => { if (user) api('/items').then(setItems, () => {}); }, [user?.email]); // eslint-disable-line
  // Выбранные вещи, которых уже нет в гардеробе, снимаются
  useEffect(() => {
    if ([...selected].some(id => !items.some(i => i.id === id))) setSelected(new Set([...selected].filter(id => items.some(i => i.id === id))));
  }, [items]); // eslint-disable-line

  const login = u => { setBanner(null); setUser(u); setTab('w'); };
  const logout = async () => { await api('/auth/logout', 'POST').catch(() => {}); setUser(null); setItems([]); setSelected(new Set()); };
  const setGender = g => { setUser(u => ({ ...u, gender: g })); setAskGender(false); };
  async function pickGender(g) {
    setGateErr('');
    try { setGender((await api('/auth/gender', 'POST', { gender: g })).gender); }
    catch (e) { setGateErr(e.message); }
  }

  if (user === undefined) return null;
  if (!user) return <Auth banner={banner} onLogin={login} />;

  const gate = !user.gender || askGender;
  // Все вкладки остаются смонтированными (скрыты), чтобы не терять введённое и результаты ИИ
  const show = t => (!gate && tab === t ? '' : 'hide');

  return (
    <main>
      <header className="top">
        <h1 className="wordmark sm">Гардероб</h1>
        <div className="acct">
          <span>{user.email}</span>
          {user.gender && <button className="link" id="chGender" onClick={() => setAskGender(true)}>{GENDER_LABEL[user.gender]} · сменить</button>}
          <button className="link" onClick={logout}>Выйти</button>
        </div>
      </header>

      {gate && (
        <section>
          <h2>Для кого подбирать одежду?</h2>
          <p className="lede">Пол нужен, чтобы стилист предлагал подходящие вещи и вёл на нужные разделы сайтов брендов. Позже его можно сменить.</p>
          <div className="chips">
            <button className="chip" onClick={() => pickGender('female')}>Женский</button>
            <button className="chip" onClick={() => pickGender('male')}>Мужской</button>
          </div>
          <div className="err" role="alert">{gateErr}</div>
        </section>
      )}

      {!gate && (
        <nav className="tabs" role="tablist">
          {TABS.map(([k, l], n) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><i>{String(n + 1).padStart(2, '0')}</i>{l}</button>
          ))}
        </nav>
      )}

      <div className={show('w')}><Wardrobe items={items} setItems={setItems} /></div>
      <div className={show('o')}><Outfits items={items} /></div>
      <div className={show('s')}><StylePhoto /></div>
      <div className={show('t')}><Trends key={user.gender} active={!gate && tab === 't'} /></div>
      <div className={show('b')}><Buy items={items} gender={user.gender} selected={selected} setSelected={setSelected} /></div>
      <div className={show('p')}>
        <Profile active={!gate && tab === 'p'} onGender={setGender}
          onDeleted={() => { setBanner({ text: 'Аккаунт удалён.' }); setUser(null); setItems([]); setSelected(new Set()); }} />
      </div>
    </main>
  );
}
