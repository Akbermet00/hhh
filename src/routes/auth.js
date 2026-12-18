const crypto = require('crypto');
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const jwt = require('jsonwebtoken');
const { appUrl, jwtSecret } = require('../config');
const { checkCode, useRecoveryCode, looksLikeRecovery } = require('../services/twofa');
const { sendMail } = require('../services/mailer');
const { setSession, clearSession, requireAuth } = require('../middleware/auth');
const ah = require('../middleware/asyncHandler');

const GENDERS = ['female', 'male'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VERIFY_TTL_HOURS = 24;
const RESEND_COOLDOWN_MS = 60 * 1000;

const clean = body => ({
  email: String((body || {}).email || '').trim().toLowerCase(),
  password: String((body || {}).password || '')
});
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const limiter = limit => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте через несколько минут.' }
});

// Создаёт одноразовую ссылку подтверждения (в базе только хэш токена) и отправляет письмо
async function sendVerification(userId, email) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `UPDATE users SET verify_hash=$1, verify_expires=now() + ($2 || ' hours')::interval, verify_sent_at=now() WHERE id=$3`,
    [sha256(token), String(VERIFY_TTL_HOURS), userId]);
  const link = `${appUrl}/api/auth/verify?token=${token}`;
  await sendMail({
    to: email,
    subject: 'Подтвердите email — Гардероб',
    text: `Здравствуйте!\n\nЧтобы активировать аккаунт в «Гардеробе», перейдите по ссылке:\n${link}\n\n` +
      `Ссылка действует ${VERIFY_TTL_HOURS} часа. Если вы не регистрировались, просто проигнорируйте это письмо.`,
    html: `<div style="font-family:Georgia,serif;max-width:480px;margin:auto;color:#171512">
      <h2 style="font-weight:400">Подтвердите email</h2>
      <p>Чтобы активировать аккаунт в «Гардеробе», нажмите на кнопку.</p>
      <p><a href="${link}" style="display:inline-block;background:#171512;color:#f3f0ea;padding:12px 22px;text-decoration:none;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Подтвердить email</a></p>
      <p style="color:#6e685f;font-size:14px">Ссылка действует ${VERIFY_TTL_HOURS} часа. Если кнопка не работает, скопируйте адрес:<br>${link}</p>
      <p style="color:#6e685f;font-size:14px">Если вы не регистрировались, проигнорируйте это письмо.</p></div>`
  });
}

router.post('/register', limiter(20), ah(async (req, res) => {
  const { email, password } = clean(req.body);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Некорректный email' });
  if (password.length < 8) return res.status(400).json({ error: 'Пароль минимум 8 символов' });
  const gender = String((req.body || {}).gender || '');
  if (!GENDERS.includes(gender)) return res.status(400).json({ error: 'Укажите пол' });
  const dup = await db.query('SELECT 1 FROM users WHERE email=$1', [email]);
  if (dup.rows.length) return res.status(409).json({ error: 'Этот email уже зарегистрирован' });
  const r = await db.query('INSERT INTO users(email,hash,gender) VALUES($1,$2,$3) RETURNING id',
    [email, bcrypt.hashSync(password, 10), gender]);
  let emailSent = true;
  try { await sendVerification(r.rows[0].id, email); }
  catch (e) { emailSent = false; console.error('Не удалось отправить письмо подтверждения:', e.message); }
  // Сессию не выдаём: вход откроется только после подтверждения почты
  res.status(201).json({ pending: true, email, emailSent });
}));

// Ссылка из письма. Токен одноразовый, срок жизни ограничен.
router.get('/verify', ah(async (req, res) => {
  const token = String(req.query.token || '');
  let ok = false;
  if (token.length >= 20 && token.length <= 100) {
    const r = await db.query(
      'UPDATE users SET verified=true, verify_hash=NULL, verify_expires=NULL WHERE verify_hash=$1 AND verify_expires > now() RETURNING id',
      [sha256(token)]);
    ok = r.rowCount === 1;
  }
  res.redirect('/?verified=' + (ok ? '1' : '0'));
}));

router.post('/resend', limiter(5), ah(async (req, res) => {
  const { email } = clean(req.body);
  const u = (await db.query('SELECT id,verified,verify_sent_at FROM users WHERE email=$1', [email])).rows[0];
  if (u && !u.verified) {
    const recently = u.verify_sent_at && Date.now() - new Date(u.verify_sent_at).getTime() < RESEND_COOLDOWN_MS;
    if (!recently) {
      try { await sendVerification(u.id, email); }
      catch (e) { console.error('Не удалось отправить письмо подтверждения:', e.message); }
    }
  }
  // Ответ одинаковый, чтобы по нему нельзя было узнать, какие email зарегистрированы
  res.json({ ok: true });
}));

router.post('/login', limiter(30), ah(async (req, res) => {
  const { email, password } = clean(req.body);
  const u = (await db.query('SELECT id,hash,gender,verified,token_version,totp_enabled FROM users WHERE email=$1', [email])).rows[0];
  if (!u || !bcrypt.compareSync(password, u.hash))
    return res.status(401).json({ error: 'Неверный email или пароль' });
  if (!u.verified)
    return res.status(403).json({ error: 'Email не подтверждён. Перейдите по ссылке из письма.', code: 'unverified' });
  if (u.totp_enabled) {
    // Пароль верный, но сессию не выдаём: нужен код 2FA. Билет живёт 5 минут и годится только для /2fa.
    const ticket = jwt.sign({ uid: u.id, tv: u.token_version, purpose: '2fa' }, jwtSecret, { expiresIn: '5m' });
    return res.json({ twofa: true, ticket });
  }
  setSession(res, u.id, u.token_version);
  res.json({ email, gender: u.gender || null });
}));

// Второй шаг входа: код из приложения-аутентификатора или резервный код
router.post('/2fa', limiter(10), ah(async (req, res) => {
  const bad = (msg, code) => res.status(401).json({ error: msg, code });
  let p;
  try { p = jwt.verify(String((req.body || {}).ticket || ''), jwtSecret); } catch { return bad('Время входа истекло. Войдите заново.', 'ticket'); }
  if (p.purpose !== '2fa') return bad('Время входа истекло. Войдите заново.', 'ticket');
  const u = (await db.query(
    'SELECT id,email,gender,token_version,totp_secret,totp_enabled,totp_last_step,recovery_hashes FROM users WHERE id=$1 AND verified', [p.uid])).rows[0];
  if (!u || !u.totp_enabled || u.token_version !== p.tv) return bad('Время входа истекло. Войдите заново.', 'ticket');

  const code = (req.body || {}).code;
  let ok = false;
  if (looksLikeRecovery(code)) {
    const left = useRecoveryCode(u.recovery_hashes, code);
    // Условие по старому значению делает списание атомарным: один код нельзя потратить дважды параллельно
    if (left !== null) ok = (await db.query('UPDATE users SET recovery_hashes=$1 WHERE id=$2 AND recovery_hashes=$3', [left, u.id, u.recovery_hashes])).rowCount === 1;
  } else {
    const step = await checkCode(u.totp_secret, code, u.totp_last_step);
    if (step !== null) ok = (await db.query(
      'UPDATE users SET totp_last_step=$1 WHERE id=$2 AND (totp_last_step IS NULL OR totp_last_step < $1)', [step, u.id])).rowCount === 1;
  }
  if (!ok) return bad('Неверный код', 'code');
  setSession(res, u.id, u.token_version);
  res.json({ email: u.email, gender: u.gender || null });
}));

router.post('/logout', (_, res) => { clearSession(res); res.json({ ok: true }); });

router.get('/me', requireAuth, ah(async (req, res) => {
  const u = (await db.query('SELECT email,gender FROM users WHERE id=$1 AND verified', [req.userId])).rows[0];
  if (!u) { clearSession(res); return res.status(401).json({ error: 'Требуется вход' }); }
  res.json(u);
}));

router.post('/gender', requireAuth, ah(async (req, res) => {
  const gender = String((req.body || {}).gender || '');
  if (!GENDERS.includes(gender)) return res.status(400).json({ error: 'Некорректное значение' });
  await db.query('UPDATE users SET gender=$1 WHERE id=$2', [gender, req.userId]);
  res.json({ gender });
}));

module.exports = router;
