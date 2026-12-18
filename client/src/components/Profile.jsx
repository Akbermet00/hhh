import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAction, Btn, Msg } from '../util.jsx';

// Вкладка «Профиль»: данные, смена пароля, 2FA, удаление аккаунта
export default function Profile({ active, onGender, onDeleted }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState(null);
  const [twofa, setTwofa] = useState(false);
  const [setup, setSetup] = useState(null);        // {qr, secret} во время настройки 2FA
  const [codes, setCodes] = useState(null);        // резервные коды сразу после включения
  const [tfCode, setTfCode] = useState('');
  const [offPw, setOffPw] = useState(''), [offCode, setOffCode] = useState('');
  const [pwCur, setPwCur] = useState(''), [pwNew, setPwNew] = useState('');
  const [delPw, setDelPw] = useState(''), [delOk, setDelOk] = useState(false);
  const data = useAction(), pw = useAction(), tf = useAction(), del = useAction();

  // Данные подгружаются при каждом открытии вкладки
  useEffect(() => {
    if (!active) return;
    data.run(async () => {
      const u = await api('/users/me');
      setEmail(u.email); setName(u.name || ''); setGender(u.gender); setTwofa(u.twofa);
      setSetup(null); setCodes(null);
    });
  }, [active]); // eslint-disable-line

  const saveData = () => data.run(async () => {
    const body = { name };
    if (gender) body.gender = gender;
    const u = await api('/users/me', 'PATCH', body);
    onGender(u.gender);
  }, 'Сохранено');

  const changePw = () => pw.run(async () => {
    await api('/users/me/password', 'POST', { currentPassword: pwCur, newPassword: pwNew });
    setPwCur(''); setPwNew('');
  }, 'Пароль изменён');

  const startTf = () => tf.run(async () => { setSetup(await api('/users/me/2fa/setup', 'POST')); setTfCode(''); });
  const enableTf = () => tf.run(async () => {
    const r = await api('/users/me/2fa/enable', 'POST', { code: tfCode });
    setSetup(null); setCodes(r.recoveryCodes); setTwofa(true);
  });
  const disableTf = () => tf.run(async () => {
    await api('/users/me/2fa/disable', 'POST', { password: offPw, code: offCode });
    setOffPw(''); setOffCode(''); setTwofa(false);
  }, 'Двухфакторная аутентификация отключена');

  const deleteAcc = () => del.run(async () => {
    if (!delOk) throw new Error('Подтвердите, что понимаете последствия');
    await api('/users/me', 'DELETE', { password: delPw });
    onDeleted();
  });

  const tfStatus = codes ? 'Включена.' : twofa
    ? 'Включена: при входе нужен код из приложения.'
    : 'Выключена. Включите, чтобы вход требовал код из приложения-аутентификатора.';

  return (
    <section>
      <h2>Профиль</h2>
      <p className="lede">{email}</p>

      <h3 className="grp">Данные</h3>
      <div className="inline pform">
        <label>Имя<input maxLength={60} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
        <div><span className="lbl">Пол</span>
          <div className="chips">
            {[['female', 'Женский'], ['male', 'Мужской']].map(([v, l]) => (
              <button type="button" className="chip" key={v} aria-pressed={gender === v} onClick={() => setGender(v)}>{l}</button>
            ))}
          </div>
        </div>
        <Btn busy={data.busy} type="button" onClick={saveData}>Сохранить</Btn>
      </div>
      <Msg act={data} />

      <h3 className="grp">Смена пароля</h3>
      <div className="inline pform">
        <label>Текущий пароль<input type="password" autoComplete="current-password" value={pwCur} onChange={e => setPwCur(e.target.value)} /></label>
        <label>Новый пароль<input type="password" autoComplete="new-password" minLength={8} value={pwNew} onChange={e => setPwNew(e.target.value)} /></label>
        <Btn busy={pw.busy} type="button" onClick={changePw}>Сменить</Btn>
      </div>
      <Msg act={pw} />
      <p className="hint">После смены пароля вы останетесь в аккаунте здесь, а на других устройствах нужно будет войти заново.</p>

      <h3 className="grp">Двухфакторная аутентификация</h3>
      <p className="hint">{tfStatus}</p>

      {codes && (
        <div>
          <p className="hint"><strong>Сохраните резервные коды.</strong> Каждый работает один раз и нужен, если пропадёт телефон. Больше они показаны не будут.</p>
          <pre className="codes">{codes.join('\n')}</pre>
          <button className="btn" type="button" onClick={() => setCodes(null)}>Я сохранил коды</button>
        </div>
      )}

      {!codes && !twofa && (
        <div>
          {!setup && <Btn busy={tf.busy} type="button" onClick={startTf}>Включить 2FA</Btn>}
          {setup && (
            <div>
              <p className="hint">1. Откройте Google Authenticator, Microsoft Authenticator или аналог и отсканируйте QR-код. 2. Введите код из приложения.</p>
              <img id="tfQr" src={setup.qr} alt="QR-код для приложения-аутентификатора" width="220" height="220" />
              <p className="hint">Не получается сканировать? Введите ключ вручную: <code>{setup.secret}</code></p>
              <div className="inline pform">
                <label>Код из приложения<input inputMode="numeric" maxLength={7} autoComplete="one-time-code" value={tfCode} onChange={e => setTfCode(e.target.value)} /></label>
                <Btn busy={tf.busy} type="button" onClick={enableTf}>Подтвердить</Btn>
              </div>
            </div>
          )}
        </div>
      )}

      {!codes && twofa && (
        <div className="inline pform">
          <label>Пароль<input type="password" autoComplete="current-password" value={offPw} onChange={e => setOffPw(e.target.value)} /></label>
          <label>Код из приложения или резервный<input maxLength={12} autoComplete="one-time-code" value={offCode} onChange={e => setOffCode(e.target.value)} /></label>
          <Btn className="btn danger" busy={tf.busy} type="button" onClick={disableTf}>Отключить 2FA</Btn>
        </div>
      )}
      <Msg act={tf} />

      <h3 className="grp">Удаление аккаунта</h3>
      <p className="hint">Аккаунт и все ваши вещи будут удалены безвозвратно.</p>
      <div className="inline pform">
        <label>Пароль<input type="password" autoComplete="current-password" value={delPw} onChange={e => setDelPw(e.target.value)} /></label>
        <label className="agree"><input type="checkbox" checked={delOk} onChange={e => setDelOk(e.target.checked)} /> Я понимаю, что это нельзя отменить</label>
        <Btn className="btn danger" busy={del.busy} type="button" onClick={deleteAcc}>Удалить аккаунт</Btn>
      </div>
      <Msg act={del} />
    </section>
  );
}
