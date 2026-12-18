import { useState } from 'react';

export const CAT = { top: 'Верх', bottom: 'Низ', shoes: 'Обувь', outer: 'Верхняя одежда' };
export const TIER = { mass: 'Доступное', premium: 'Брендовое', designer: 'Дизайнерское' };
export const GENDER_LABEL = { female: 'Женский', male: 'Мужской' };

// Уменьшает фото до 800 px и сжимает в JPEG, чтобы не гонять мегабайты и не раздувать базу
export function shrink(file) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, 800 / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = im.width * s; c.height = im.height * s;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      ok(c.toDataURL('image/jpeg', 0.7));
    };
    im.onerror = () => fail(new Error('Не удалось прочитать фото'));
    im.src = URL.createObjectURL(file);
  });
}

// Запуск действия: блокирует кнопку, ловит ошибку, при успехе может показать сообщение
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  async function run(fn, okText = '') {
    setBusy(true); setErr(''); setOk('');
    try { const r = await fn(); if (okText) setOk(okText); return r; }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }
  return { busy, err, ok, run, setErr, setOk };
}

// Кнопка с индикатором занятости (многоточие вместо подписи)
export function Btn({ busy, children, className = 'btn', ...rest }) {
  return <button className={className} disabled={busy || rest.disabled} {...rest}>{busy ? '…' : children}</button>;
}
export const Err = ({ text, id }) => <div className="err" id={id} role="alert">{text}</div>;
// Сообщение в профиле: ошибка акцентным цветом, успех обычным
export const Msg = ({ act }) => (
  <div className={'msg' + (act.ok && !act.err ? ' ok' : '')} role="alert">{act.err || act.ok}</div>
);
