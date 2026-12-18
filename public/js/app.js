const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAT = { top: 'Верх', bottom: 'Низ', shoes: 'Обувь', outer: 'Верхняя одежда' };
let items = [], authMode = 'login', gender = null;
const GENDER_LABEL = { female: 'Женский', male: 'Мужской' };
const selected = new Set();

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith('/auth/')) showAuth();
  if (!r.ok) { const err = new Error(data.error || 'Ошибка ' + r.status); err.code = data.code; throw err; }
  return data;
}

// Запуск действия с блокировкой кнопки и выводом ошибки
async function run(btn, errSel, fn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = '…';
  $(errSel).textContent = ''; $(errSel).classList.remove('ok');
  try { await fn(); } catch (e) { $(errSel).textContent = e.message; }
  btn.disabled = false; btn.textContent = label;
}

function shrink(f) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, 800 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = im.width * s; c.height = im.height * s;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      ok(c.toDataURL('image/jpeg', .7));
    };
    im.onerror = () => fail(new Error('Не удалось прочитать фото'));
    im.src = URL.createObjectURL(f);
  });
}

/* ---------- Авторизация ---------- */
function showAuth() { $('#auth').classList.remove('hide'); $('#app').classList.add('hide'); }
function showApp(email, g) {
  $('#auth').classList.add('hide'); $('#app').classList.remove('hide');
  $('#who').textContent = email; setGender(g); loadItems();
}
// Пол: показывает/скрывает экран выбора, обновляет фильтры типов
function setGender(g) {
  gender = g || null;
  $('#chGender').textContent = gender ? GENDER_LABEL[gender] + ' · сменить' : '';
  const need = !gender;
  $('#gate').classList.toggle('hide', !need);
  $('#mainTabs').classList.toggle('hide', need);
  document.querySelectorAll('main > section:not(#gate)').forEach(s => { if (need) s.classList.add('hide'); });
  if (!need) { openTab(document.querySelector('nav button.on')?.dataset.t || 'w'); }
  if (gender === 'male') types.delete('skirts');
  renderChips();
  $('#tr').innerHTML = '';
}
$('#chGender').onclick = () => { $('#gate').classList.remove('hide'); $('#mainTabs').classList.add('hide');
  document.querySelectorAll('main > section:not(#gate)').forEach(s => s.classList.add('hide')); };
$('#gate').onclick = async e => {
  const g = e.target.dataset.g; if (!g) return;
  $('#gateErr').textContent = '';
  try { const r = await api('/auth/gender', 'POST', { gender: g }); setGender(r.gender); }
  catch (err) { $('#gateErr').textContent = err.message; }
};
function setAuthMode(m) {
  authMode = m;
  $('#authSubmit').textContent = m === 'login' ? 'Войти' : 'Зарегистрироваться';
  $('#authSwitch').textContent = m === 'login' ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Войти';
  $('#password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('#genderField').classList.toggle('hide', m === 'login');
  $('#authErr').textContent = '';
}
$('#authSwitch').onclick = () => setAuthMode(authMode === 'login' ? 'register' : 'login');
$('#authForm').onsubmit = e => {
  e.preventDefault();
  run($('#authSubmit'), '#authErr', async () => {
    const body = { email: $('#email').value, password: $('#password').value };
    if (authMode === 'register') {
      body.gender = (document.querySelector('input[name=gender]:checked') || {}).value;
      if (!body.gender) throw new Error('Укажите пол');
    }
    let r;
    try { r = await api('/auth/' + authMode, 'POST', body); }
    catch (err) { if (err.code === 'unverified') { showVerify(body.email, true); return; } throw err; }
    $('#password').value = '';
    if (r.pending) { showVerify(r.email, r.emailSent); return; }
    if (r.twofa) { showTwofa(r.ticket); return; }
    showApp(r.email, r.gender);
  });
};

/* ---------- Второй шаг входа (2FA) ---------- */
let twofaTicket = '';
function showTwofa(ticket) {
  twofaTicket = ticket;
  $('#authInfo').textContent = ''; $('#authInfo').className = '';
  $('#authForm').classList.add('hide'); $('#twofaBox').classList.remove('hide');
  $('#twofaCode').value = ''; $('#twofaErr').textContent = ''; $('#twofaCode').focus();
}
function leaveTwofa() {
  twofaTicket = '';
  $('#twofaBox').classList.add('hide'); $('#authForm').classList.remove('hide'); setAuthMode('login');
}
$('#twofaBack').onclick = leaveTwofa;
$('#twofaBox').onsubmit = e => {
  e.preventDefault();
  run($('#twofaSubmit'), '#twofaErr', async () => {
    let r;
    try { r = await api('/auth/2fa', 'POST', { ticket: twofaTicket, code: $('#twofaCode').value }); }
    catch (err) {
      if (err.code === 'ticket') { leaveTwofa(); $('#authErr').textContent = err.message; return; }
      throw err;
    }
    $('#twofaBox').classList.add('hide'); $('#authForm').classList.remove('hide');
    showApp(r.email, r.gender);
  });
};

/* ---------- Подтверждение email ---------- */
let pendingEmail = '';
function showVerify(email, emailSent) {
  pendingEmail = email;
  $('#authInfo').textContent = ''; $('#authInfo').className = '';
  $('#authForm').classList.add('hide'); $('#verifyNotice').classList.remove('hide');
  $('#verifyErr').textContent = '';
  $('#verifyText').textContent = emailSent
    ? `Мы отправили письмо со ссылкой на ${email}. Перейдите по ней, чтобы активировать аккаунт. Ссылка действует 24 часа, проверьте и папку «Спам».`
    : `Аккаунт создан, но письмо отправить не удалось. Нажмите кнопку ниже, чтобы повторить.`;
}
$('#resend').onclick = () => run($('#resend'), '#verifyErr', async () => {
  await api('/auth/resend', 'POST', { email: pendingEmail });
  $('#verifyText').textContent = 'Если аккаунт ещё не подтверждён, письмо отправлено повторно. Новое письмо можно запросить раз в минуту.';
});
$('#backToLogin').onclick = () => {
  $('#verifyNotice').classList.add('hide'); $('#authForm').classList.remove('hide'); setAuthMode('login');
};
// Пользователь вернулся по ссылке из письма: /?verified=1 или /?verified=0
function showVerifyResult() {
  const v = new URLSearchParams(location.search).get('verified');
  if (v === null) return;
  history.replaceState(null, '', location.pathname);
  const box = $('#authInfo');
  box.className = 'info' + (v === '1' ? '' : ' bad');
  box.textContent = v === '1'
    ? 'Email подтверждён. Теперь можно войти.'
    : 'Ссылка недействительна или устарела. Войдите и запросите новое письмо.';
}
$('#logout').onclick = async () => { await api('/auth/logout', 'POST').catch(() => {}); items = []; showAuth(); };

/* ---------- Гардероб ---------- */
async function loadItems() { items = await api('/items'); drawItems(); }
function drawItems() {
  $('#list').innerHTML = items.map(i => `<figure><img src="${esc(i.photo)}" alt="${esc(i.name)}">
    <figcaption><span class="nm">${esc(i.name || 'Без названия')}</span>
    <span class="mt">${esc(CAT[i.category] || i.category)}${i.color ? ' · ' + esc(i.color) : ''}</span>
    ${i.style ? `<span class="mt">${esc(i.style)}</span>` : ''}
    <span class="acts"><button class="link" data-edit="${i.id}">изменить</button><button class="link" data-del="${i.id}">убрать</button></span></figcaption></figure>`).join('')
    || '<p class="empty">Пока пусто. Добавьте первую вещь: загрузите фото.</p>';
  renderPicker();
}

/* ---------- «Что купить»: выбор вещей и типов ---------- */
const TYPES = [['tops', 'Верх'], ['jeans', 'Джинсы'], ['trousers', 'Брюки'], ['skirts', 'Юбки и платья'],
  ['outer', 'Верхняя одежда'], ['shoes', 'Обувь'], ['bags', 'Сумки'], ['accessories', 'Аксессуары']];
const types = new Set();

function renderPicker() {
  for (const id of [...selected]) if (!items.some(i => i.id === id)) selected.delete(id);
  $('#picker').innerHTML = items.map(i => `<label class="pk"><input type="checkbox" data-pick="${i.id}" ${selected.has(i.id) ? 'checked' : ''}>
    <img src="${esc(i.photo)}" alt=""><span>${esc(i.name || CAT[i.category])}</span></label>`).join('')
    || '<p class="empty">Сначала добавьте вещи в гардероб.</p>';
  updatePickSummary();
}
function updatePickSummary() {
  $('#pickSummary').textContent = selected.size ? `Выбрано вещей: ${selected.size}` : 'Ничего не выбрано: подбор ко всему гардеробу';
}
$('#picker').onchange = e => {
  const id = Number(e.target.dataset.pick); if (!id) return;
  e.target.checked ? selected.add(id) : selected.delete(id); updatePickSummary();
};
$('#pickAll').onclick = () => { items.forEach(i => selected.add(i.id)); renderPicker(); };
$('#pickNone').onclick = () => { selected.clear(); renderPicker(); };

function renderChips() {
  $('#chips').innerHTML = TYPES.filter(([k]) => !(gender === 'male' && k === 'skirts')).map(([k, l]) => `<button type="button" class="chip" data-type="${k}" aria-pressed="${types.has(k)}">${l}</button>`).join('');
  $('#chipHint').textContent = types.size ? '' : 'Ничего не выбрано: подойдут любые типы вещей.';
}
$('#chips').onclick = e => {
  const k = e.target.dataset.type; if (!k) return;
  types.has(k) ? types.delete(k) : types.add(k); renderChips();
};
renderChips();

let currentPhoto = '';   // новое фото, выбранное пользователем (пусто = не менялось)
let editingId = null;    // id вещи, которую сейчас редактируем

function syncForm() {
  $('#add').textContent = editingId ? 'Сохранить изменения' : 'Добавить в гардероб';
  $('#cancelEdit').classList.toggle('hide', !editingId);
  $('#formTitle').textContent = editingId ? 'Редактирование вещи' : 'Новая вещь';
}
function resetForm() {
  editingId = null; currentPhoto = '';
  $('#file').value = ''; $('#preview').classList.add('hide');
  ['#name', '#col', '#sty'].forEach(s => $(s).value = ''); $('#cat').value = 'top';
  $('#addErr').textContent = ''; syncForm();
}
function startEdit(id) {
  const it = items.find(i => String(i.id) === String(id)); if (!it) return;
  editingId = it.id; currentPhoto = '';
  $('#name').value = it.name || ''; $('#cat').value = it.category; $('#col').value = it.color || ''; $('#sty').value = it.style || '';
  $('#file').value = ''; $('#preview').src = it.photo; $('#preview').classList.remove('hide');
  $('#addErr').textContent = ''; syncForm();
  $('#formTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('#cancelEdit').onclick = resetForm;

$('#list').onclick = async e => {
  if (e.target.dataset.edit) return startEdit(e.target.dataset.edit);
  const id = e.target.dataset.del; if (!id) return;
  try {
    await api('/items/' + id, 'DELETE');
    items = items.filter(i => String(i.id) !== id); selected.delete(Number(id));
    if (String(editingId) === id) resetForm();
    drawItems();
  } catch (err) { $('#addErr').textContent = err.message; }
};

$('#file').onchange = async () => {
  const f = $('#file').files[0]; currentPhoto = '';
  if (!f) { if (!editingId) $('#preview').classList.add('hide'); return; }
  $('#preview').classList.remove('hide');
  try { currentPhoto = await shrink(f); $('#preview').src = currentPhoto; }
  catch (e) { $('#addErr').textContent = e.message; }
};
$('#detect').onclick = () => run($('#detect'), '#addErr', async () => {
  const photo = currentPhoto || (editingId && items.find(i => i.id === editingId)?.photo);
  if (!photo) throw new Error('Сначала выберите фото');
  const r = await api('/ai/analyze', 'POST', { photo });
  $('#name').value = r.name; $('#cat').value = r.category; $('#col').value = r.color; $('#sty').value = r.style;
});
$('#add').onclick = () => run($('#add'), '#addErr', async () => {
  const body = { name: $('#name').value, category: $('#cat').value, color: $('#col').value, style: $('#sty').value };
  if (editingId) {
    if (currentPhoto) body.photo = currentPhoto;               // фото шлём, только если выбрали новое
    const it = await api('/items/' + editingId, 'PUT', body);
    items = items.map(i => (i.id === it.id ? it : i));
  } else {
    if (!currentPhoto) throw new Error('Сначала выберите фото');
    body.photo = currentPhoto;
    items.unshift(await api('/items', 'POST', body));
  }
  drawItems(); resetForm();
}).then(syncForm);

/* ---------- Образы ---------- */
$('#gen').onclick = () => run($('#gen'), '#genErr', async () => {
  const r = await api('/ai/outfit', 'POST', { occasion: $('#occasion').value, weather: $('#weather').value });
  const byId = new Map(items.map(i => [i.id, i]));
  $('#out').innerHTML = r.outfits.map((o, n) => `<article class="look"><span class="no">Образ ${String(n + 1).padStart(2, '0')}</span>
    <h3>${esc(o.title)}</h3>
    <div class="strip">${o.item_ids.map(id => byId.get(id)).filter(Boolean).map(i =>
      `<figure><img src="${esc(i.photo)}" alt=""><figcaption><span class="nm">${esc(i.name || CAT[i.category])}</span></figcaption></figure>`).join('')}</div>
    <p class="why">${esc(o.why)}</p></article>`).join('') || '<p class="empty">Не удалось составить образы.</p>';
});

/* ---------- Стилист по фото ---------- */
$('#sfile').onchange = async () => {
  const f = $('#sfile').files[0];
  try { $('#sprev').src = f ? await shrink(f) : ''; } catch (e) { $('#styleErr').textContent = e.message; }
  $('#sprev').classList.toggle('hide', !f);
};
const list = a => a.length ? '<ul>' + a.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : '';
$('#sgo').onclick = () => run($('#sgo'), '#styleErr', async () => {
  if (!$('#sfile').files[0]) throw new Error('Сначала выберите фото');
  const r = await api('/ai/style-photo', 'POST', { photo: $('#sprev').src, occasion: $('#socc').value });
  $('#sout').innerHTML = `<div class="note"><p>${esc(r.summary)}</p>
    ${r.good.length ? '<h4>Удачно</h4>' + list(r.good) : ''}
    ${r.improve.length ? '<h4>Что улучшить</h4>' + list(r.improve) : ''}
    ${r.swap_ideas.length ? '<h4>Идеи и бренды</h4>' + list(r.swap_ideas) : ''}</div>`;
});

/* ---------- Тренды ---------- */
const SRC = { live: 'Актуально: Gemini и поиск Google', ai: 'Подборка Gemini по его знаниям (поиск Google недоступен)' };
async function trends(q) {
  $('#trErr').textContent = '';
  try {
    const r = await api('/trends?q=' + encodeURIComponent(q.trim()));
    $('#trSrc').textContent = SRC[r.source] || 'Резервный список (ИИ недоступен)';
    $('#tr').innerHTML = r.trends.map(t => `<article class="trend"><div>
      <h3>${esc(t.name)}</h3>${t.note ? `<p>${esc(t.note)}</p>` : ''}
      ${t.tags.length ? `<div class="tags">${t.tags.map(esc).join(' · ')}</div>` : ''}
      ${t.brands && t.brands.length ? `<div class="brands">${t.brands.map(b => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}</a>`).join(', ')}</div>` : ''}</div></article>`).join('');
  } catch (e) { $('#trErr').textContent = e.message; }
}
$('#go').onclick = () => { const b = $('#go'); b.disabled = true; trends($('#q').value).finally(() => b.disabled = false); };
$('#q').onkeydown = e => e.key === 'Enter' && $('#go').click();

/* ---------- Что купить ---------- */
const TIER = { mass: 'Доступное', premium: 'Брендовое', designer: 'Дизайнерское' };
$('#rec').onclick = () => run($('#rec'), '#recErr', async () => {
  const body = {};
  if (selected.size) body.item_ids = [...selected];
  if (types.size) body.types = [...types];
  const r = await api('/ai/recommend', 'POST', body);
  const byId = new Map(items.map(i => [i.id, i]));
  $('#recOut').innerHTML = (r.gaps ? `<p class="lede" style="margin-top:22px">${esc(r.gaps)}</p>` : '') +
    r.purchases.map(p => `<article class="buy"><div>
      <span class="tier ${esc(p.tier)}">${TIER[p.tier] || ''}</span>
      <h3><a class="plink" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a></h3>${p.brand ? `<div class="brand">${esc(p.brand)} · сайт бренда ↗</div>` : ''}<p>${esc(p.why)}</p>
      ${p.pair_ids.length ? `<div class="pairs"><small>Сочетается с</small>${p.pair_ids.map(id => byId.get(id)).filter(Boolean).map(i => `<img src="${esc(i.photo)}" alt="${esc(i.name)}" title="${esc(i.name)}">`).join('')}</div>` : ''}</div></article>`).join('') || '<p class="empty">Gemini не вернул рекомендаций. Попробуйте ещё раз.</p>';
});

/* ---------- Профиль ---------- */
let pGender = null;
const say = (sel, text, bad) => { const el = $(sel); el.textContent = text; el.className = 'msg' + (bad ? ' bad' : ' ok'); };
function markGender() { document.querySelectorAll('[data-pg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pg === pGender))); }
async function loadProfile() {
  try {
    const u = await api('/users/me');
    $('#pEmail').textContent = u.email; $('#pName').value = u.name || ''; pGender = u.gender; markGender();
    drawTwofa(u.twofa);
  } catch (e) { say('#pMsg', e.message, true); }
}

/* 2FA в профиле: выключена → настройка (QR + код) → резервные коды → включена */
function drawTwofa(on) {
  $('#tfStatus').textContent = on ? 'Включена: при входе нужен код из приложения.' : 'Выключена. Включите, чтобы вход требовал код из приложения-аутентификатора.';
  $('#tfOff').classList.toggle('hide', on); $('#tfOn').classList.toggle('hide', !on);
  $('#tfSetup').classList.add('hide'); $('#tfStart').classList.toggle('hide', on);
}
$('#tfStart').onclick = () => run($('#tfStart'), '#tfMsg', async () => {
  const s = await api('/users/me/2fa/setup', 'POST');
  $('#tfQr').src = s.qr; $('#tfSecret').textContent = s.secret; $('#tfCode').value = '';
  $('#tfSetup').classList.remove('hide'); $('#tfStart').classList.add('hide');
});
$('#tfEnable').onclick = () => run($('#tfEnable'), '#tfMsg', async () => {
  const r = await api('/users/me/2fa/enable', 'POST', { code: $('#tfCode').value });
  $('#tfCodesList').textContent = r.recoveryCodes.join('\n');
  $('#tfOff').classList.add('hide'); $('#tfCodes').classList.remove('hide');
  $('#tfStatus').textContent = 'Включена.';
});
$('#tfSaved').onclick = () => { $('#tfCodes').classList.add('hide'); $('#tfCodesList').textContent = ''; drawTwofa(true); };
$('#tfDisable').onclick = () => run($('#tfDisable'), '#tfMsg', async () => {
  await api('/users/me/2fa/disable', 'POST', { password: $('#tfOffPw').value, code: $('#tfOffCode').value });
  $('#tfOffPw').value = ''; $('#tfOffCode').value = '';
  drawTwofa(false); say('#tfMsg', 'Двухфакторная аутентификация отключена');
});
document.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { pGender = b.dataset.pg; markGender(); });
$('#pSave').onclick = () => run($('#pSave'), '#pMsg', async () => {
  const body = { name: $('#pName').value };
  if (pGender) body.gender = pGender;
  const u = await api('/users/me', 'PATCH', body);
  setGender(u.gender);   // обновит фильтры и тренды, вкладка «Профиль» остаётся открытой
  say('#pMsg', 'Сохранено');
});
$('#pwSave').onclick = () => run($('#pwSave'), '#pwMsg', async () => {
  await api('/users/me/password', 'POST', { currentPassword: $('#pwCur').value, newPassword: $('#pwNew').value });
  $('#pwCur').value = ''; $('#pwNew').value = '';
  say('#pwMsg', 'Пароль изменён');
});
$('#delAcc').onclick = () => run($('#delAcc'), '#delMsg', async () => {
  if (!$('#delOk').checked) throw new Error('Подтвердите, что понимаете последствия');
  await api('/users/me', 'DELETE', { password: $('#delPw').value });
  items = []; selected.clear(); $('#delPw').value = ''; $('#delOk').checked = false;
  setAuthMode('login'); showAuth();
  const box = $('#authInfo'); box.className = 'info'; box.textContent = 'Аккаунт удалён.';
});

/* ---------- Вкладки ---------- */
const TABS = ['w', 'o', 's', 't', 'b', 'p'];
function openTab(t) {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  TABS.forEach(s => $('#' + s).classList.toggle('hide', s !== t));
  if (t === 't' && !$('#tr').innerHTML) trends('');
  if (t === 'p') loadProfile();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => openTab(b.dataset.t));

/* ---------- Старт ---------- */
(async () => {
  showVerifyResult();
  try { const me = await api('/auth/me'); showApp(me.email, me.gender); } catch { showAuth(); }
})();
