const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const { setSession, clearSession } = require('../middleware/auth');
const ah = require('../middleware/asyncHandler');
const { newSetup, checkCode, newRecoveryCodes, useRecoveryCode, looksLikeRecovery } = require('../services/twofa');

const GENDERS = ['female', 'male'];
const sensitive = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте через несколько минут.' }
});

const profile = async uid =>
  (await db.query('SELECT email,name,gender,created,totp_enabled AS twofa FROM users WHERE id=$1', [uid])).rows[0];

// Все маршруты ниже работают только с данными текущего пользователя (req.userId из JWT)

// Read
router.get('/me', ah(async (req, res) => {
  res.json(await profile(req.userId));
}));

// Update: имя и пол (email меняться не может: он привязан к подтверждению почты)
router.patch('/me', ah(async (req, res) => {
  const b = req.body || {};
  const sets = [], vals = [];
  if ('name' in b) sets.push(`name=$${vals.push(String(b.name || '').trim().slice(0, 60))}`);
  if ('gender' in b) {
    if (!GENDERS.includes(b.gender)) return res.status(400).json({ error: 'Некорректное значение пола' });
    sets.push(`gender=$${vals.push(b.gender)}`);
  }
  if (!sets.length) return res.status(400).json({ error: 'Нечего обновлять' });
  vals.push(req.userId);
  await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id=$${vals.length}`, vals);
  res.json(await profile(req.userId));
}));

// Смена пароля: нужен текущий пароль. Остальные устройства выходят из аккаунта, текущее остаётся.
router.post('/me/password', sensitive, ah(async (req, res) => {
  const cur = String((req.body || {}).currentPassword || '');
  const next = String((req.body || {}).newPassword || '');
  if (next.length < 8) return res.status(400).json({ error: 'Новый пароль минимум 8 символов' });
  if (next === cur) return res.status(400).json({ error: 'Новый пароль должен отличаться от текущего' });
  const u = (await db.query('SELECT hash FROM users WHERE id=$1', [req.userId])).rows[0];
  if (!bcrypt.compareSync(cur, u.hash)) return res.status(403).json({ error: 'Неверный текущий пароль' });
  const r = await db.query('UPDATE users SET hash=$1, token_version=token_version+1 WHERE id=$2 RETURNING token_version',
    [bcrypt.hashSync(next, 10), req.userId]);
  setSession(res, req.userId, r.rows[0].token_version);
  res.json({ ok: true });
}));

/* ---------- Двухфакторная аутентификация (TOTP) ---------- */

// 1) Начало настройки: новый секрет сохраняется как «ожидающий» (2FA ещё выключена), возвращаются QR и ключ
router.post('/me/2fa/setup', sensitive, ah(async (req, res) => {
  const u = (await db.query('SELECT email,totp_enabled FROM users WHERE id=$1', [req.userId])).rows[0];
  if (u.totp_enabled) return res.status(409).json({ error: '2FA уже включена' });
  const s = await newSetup(u.email);
  await db.query('UPDATE users SET totp_secret=$1, totp_last_step=NULL WHERE id=$2', [s.encrypted, req.userId]);
  res.json({ qr: s.qr, secret: s.secret });
}));

// 2) Подтверждение кодом из приложения: включает 2FA и один раз выдаёт резервные коды
router.post('/me/2fa/enable', sensitive, ah(async (req, res) => {
  const u = (await db.query('SELECT totp_secret,totp_enabled FROM users WHERE id=$1', [req.userId])).rows[0];
  if (u.totp_enabled) return res.status(409).json({ error: '2FA уже включена' });
  if (!u.totp_secret) return res.status(400).json({ error: 'Сначала начните настройку' });
  const step = await checkCode(u.totp_secret, (req.body || {}).code, null);
  if (step === null) return res.status(400).json({ error: 'Неверный код' });
  const rc = newRecoveryCodes();
  await db.query('UPDATE users SET totp_enabled=true, totp_last_step=$1, recovery_hashes=$2 WHERE id=$3', [step, rc.hashes, req.userId]);
  res.json({ ok: true, recoveryCodes: rc.codes });
}));

// Отключение: нужен пароль и код (из приложения или резервный). Секрет и резервные коды стираются.
router.post('/me/2fa/disable', sensitive, ah(async (req, res) => {
  const b = req.body || {};
  const u = (await db.query('SELECT hash,totp_secret,totp_enabled,totp_last_step,recovery_hashes FROM users WHERE id=$1', [req.userId])).rows[0];
  if (!u.totp_enabled) return res.status(400).json({ error: '2FA не включена' });
  if (!bcrypt.compareSync(String(b.password || ''), u.hash)) return res.status(403).json({ error: 'Неверный пароль' });
  const ok = looksLikeRecovery(b.code)
    ? useRecoveryCode(u.recovery_hashes, b.code) !== null
    : (await checkCode(u.totp_secret, b.code, u.totp_last_step)) !== null;
  if (!ok) return res.status(403).json({ error: 'Неверный код' });
  await db.query('UPDATE users SET totp_enabled=false, totp_secret=NULL, totp_last_step=NULL, recovery_hashes=NULL WHERE id=$1', [req.userId]);
  res.json({ ok: true });
}));

// Delete: удаляет аккаунт и все его вещи (ON DELETE CASCADE). Нужен пароль.
router.delete('/me', sensitive, ah(async (req, res) => {
  const pw = String((req.body || {}).password || '');
  const u = (await db.query('SELECT hash FROM users WHERE id=$1', [req.userId])).rows[0];
  if (!bcrypt.compareSync(pw, u.hash)) return res.status(403).json({ error: 'Неверный пароль' });
  await db.query('DELETE FROM users WHERE id=$1', [req.userId]);
  clearSession(res);
  res.json({ ok: true });
}));

module.exports = router;
