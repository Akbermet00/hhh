const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Минимальная загрузка .env без зависимостей
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const isProd = process.env.NODE_ENV === 'production';
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  if (isProd) throw new Error('JWT_SECRET обязателен в production');
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('JWT_SECRET не задан: используется временный, сессии сбросятся при перезапуске');
}

// Почта для писем с подтверждением. Самый простой вариант — Gmail:
// GMAIL_USER и GMAIL_APP_PASSWORD (пароль приложения Google, не обычный пароль от почты).
// Любой другой SMTP: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS.
const port = process.env.PORT || 3000;
const gmailUser = process.env.GMAIL_USER || '';
const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
const smtp = {
  host: process.env.SMTP_HOST || (gmailUser ? 'smtp.gmail.com' : ''),
  port: Number(process.env.SMTP_PORT || 465),
  user: process.env.SMTP_USER || gmailUser,
  pass: process.env.SMTP_PASS || gmailPass,
  from: process.env.MAIL_FROM || ''
};

module.exports = {
  isProd,
  port,
  smtp,
  appUrl: (process.env.APP_URL || 'http://localhost:' + port).replace(/\/+$/, ''),
  databaseUrl: process.env.DATABASE_URL || '',
  databaseSsl: process.env.DATABASE_SSL !== 'false',
  jwtSecret,
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite',
  trendsTtlMs: 12 * 60 * 60 * 1000
};
