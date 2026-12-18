import { useState } from 'react';
import { api } from '../api.js';
import { useAction, Btn, Err } from '../util.jsx';

// Экран входа: форма (вход / регистрация) → «проверьте почту» → код 2FA
export default function Auth({ banner, onLogin }) {
  const [mode, setMode] = useState('login');
  const [step, setStep] = useState('form');          // form | verify | twofa
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [gender, setGender] = useState('');
  const [verifyText, setVerifyText] = useState('');
  const [ticket, setTicket] = useState('');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState(banner);          // баннер: «email подтверждён», «аккаунт удалён»
  const form = useAction(), verify = useAction(), tf = useAction();

  const toLogin = () => { setStep('form'); setMode('login'); form.setErr(''); };
  const sentText = (addr, sent) => sent
    ? `Мы отправили письмо со ссылкой на ${addr}. Перейдите по ней, чтобы активировать аккаунт. Ссылка действует 24 часа, проверьте и папку «Спам».`
    : 'Аккаунт создан, но письмо отправить не удалось. Нажмите кнопку ниже, чтобы повторить.';

  const submit = e => {
    e.preventDefault();
    form.run(async () => {
      if (mode === 'register' && !gender) throw new Error('Укажите пол');
      const body = { email, password };
      if (mode === 'register') body.gender = gender;
      let r;
      try { r = await api('/auth/' + mode, 'POST', body); }
      catch (err) {
        if (err.code === 'unverified') { setInfo(null); setVerifyText(sentText(email, true)); setStep('verify'); return; }
        throw err;
      }
      setPassword('');
      if (r.pending) { setInfo(null); setVerifyText(sentText(r.email, r.emailSent)); setStep('verify'); return; }
      if (r.twofa) { setInfo(null); setTicket(r.ticket); setCode(''); tf.setErr(''); setStep('twofa'); return; }
      onLogin(r);
    });
  };

  const resend = () => verify.run(async () => {
    await api('/auth/resend', 'POST', { email });
    setVerifyText('Если аккаунт ещё не подтверждён, письмо отправлено повторно. Новое письмо можно запросить раз в минуту.');
  });

  const submitCode = e => {
    e.preventDefault();
    tf.run(async () => {
      try { onLogin(await api('/auth/2fa', 'POST', { ticket, code })); }
      catch (err) {
        if (err.code === 'ticket') { toLogin(); form.setErr(err.message); return; }  // билет истёк: назад ко входу
        throw err;
      }
    });
  };

  return (
    <div className="auth">
      <p className="eyebrow">Личный стилист</p>
      <h1 className="wordmark">Гардероб</h1>
      <p className="lede">Загрузите вещи. Получите образы, тренды сезона и список того, чего вам действительно не хватает.</p>
      {info && <div className={'info' + (info.bad ? ' bad' : '')} role="status">{info.text}</div>}

      {step === 'verify' && (
        <div className="notice">
          <h2>Проверьте почту</h2>
          <p className="lede">{verifyText}</p>
          <Err text={verify.err} />
          <Btn busy={verify.busy} type="button" onClick={resend}>Отправить письмо ещё раз</Btn>
          <button className="link" type="button" onClick={toLogin}>Вернуться ко входу</button>
        </div>
      )}

      {step === 'twofa' && (
        <form className="notice" id="twofaBox" autoComplete="off" onSubmit={submitCode}>
          <h2>Код подтверждения</h2>
          <p className="lede">Введите 6-значный код из приложения-аутентификатора. Если телефона нет под рукой, введите резервный код вида abcde-fghij.</p>
          <label>Код
            <input autoFocus autoComplete="one-time-code" maxLength={12} required value={code} onChange={e => setCode(e.target.value)} />
          </label>
          <Err text={tf.err} />
          <Btn busy={tf.busy} type="submit">Войти</Btn>
          <button className="link" type="button" onClick={toLogin}>Назад</button>
        </form>
      )}

      {step === 'form' && (
        <form onSubmit={submit}>
          <label>Email
            <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label>Пароль
            <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required
              value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          {mode === 'register' && (
            <fieldset className="gender"><legend>Пол</legend>
              {[['female', 'Женский'], ['male', 'Мужской']].map(([v, l]) => (
                <label className="radio" key={v}>
                  <input type="radio" name="gender" value={v} checked={gender === v} onChange={() => setGender(v)} /><span>{l}</span>
                </label>
              ))}
            </fieldset>
          )}
          <Err text={form.err} />
          <Btn busy={form.busy} type="submit">{mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</Btn>
          <button className="link" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); form.setErr(''); }}>
            {mode === 'login' ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Войти'}
          </button>
        </form>
      )}
    </div>
  );
}
