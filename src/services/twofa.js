const crypto = require('crypto');
const { generateSecret, generateURI, verify } = require('otplib');
const QRCode = require('qrcode');
const { jwtSecret } = require('../config');

const ISSUER = 'Гардероб';
const KEY = crypto.createHash('sha256').update('totp-secret-key:' + jwtSecret).digest(); // 32 байта для AES-256
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

// Секрет TOTP шифруется (AES-256-GCM), чтобы одна утечка базы не раскрывала коды пользователей
function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
function decrypt(stored) {
  const [iv, tag, enc] = stored.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

async function newSetup(email) {
  const secret = generateSecret();
  const uri = generateURI({ issuer: ISSUER, label: email, secret });
  return { secret, encrypted: encrypt(secret), qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
}

// Проверка кода из приложения. Допускается соседний 30-секундный шаг (расхождение часов).
// Возвращает номер шага: его сохраняют, чтобы тот же код нельзя было использовать дважды.
async function checkCode(encryptedSecret, code, lastStep) {
  const token = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(token)) return null;
  const r = await verify({ secret: decrypt(encryptedSecret), token, epochTolerance: 30 });
  if (!r.valid) return null;
  if (lastStep != null && r.timeStep <= Number(lastStep)) return null;
  return r.timeStep;
}

// Резервные коды: 10 штук вида abcde-fghij, показываются один раз, в базе только хэши
function newRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => {
    const s = crypto.randomBytes(5).toString('hex');
    return s.slice(0, 5) + '-' + s.slice(5);
  });
  return { codes, hashes: JSON.stringify(codes.map(sha256)) };
}
const normCode = c => String(c || '').trim().toLowerCase();
// Возвращает новый JSON хэшей без использованного кода или null, если код не подошёл
function useRecoveryCode(hashesJson, code) {
  const list = JSON.parse(hashesJson || '[]');
  const i = list.indexOf(sha256(normCode(code)));
  if (i < 0) return null;
  list.splice(i, 1);
  return JSON.stringify(list);
}
const looksLikeRecovery = c => /^[0-9a-f]{5}-[0-9a-f]{5}$/.test(normCode(c));

module.exports = { newSetup, checkCode, newRecoveryCodes, useRecoveryCode, looksLikeRecovery };
