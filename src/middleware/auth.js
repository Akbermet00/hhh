const jwt = require('jsonwebtoken');
const { jwtSecret, isProd } = require('../config');
const db = require('../db');

const COOKIE = 'token';

// JWT в httpOnly-cookie. tv — версия токена пользователя: после смены пароля или удаления аккаунта
// версия в базе растёт, и все ранее выданные токены перестают действовать.
function setSession(res, userId, tokenVersion = 0) {
  const token = jwt.sign({ uid: userId, tv: tokenVersion }, jwtSecret, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 30 * 24 * 3600 * 1000
  });
}
const clearSession = res => res.clearCookie(COOKIE);

async function requireAuth(req, res, next) {
  let payload;
  try { payload = jwt.verify(req.cookies[COOKIE] || '', jwtSecret); }
  catch { return res.status(401).json({ error: 'Требуется вход' }); }
  try {
    const u = (await db.query('SELECT token_version FROM users WHERE id=$1 AND verified', [payload.uid])).rows[0];
    if (!u || u.token_version !== (payload.tv || 0)) return res.status(401).json({ error: 'Требуется вход' });
    req.userId = payload.uid;
    next();
  } catch (e) { next(e); }
}

module.exports = { setSession, clearSession, requireAuth };
