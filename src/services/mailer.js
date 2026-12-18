const nodemailer = require('nodemailer');
const { smtp, isProd } = require('../config');

let transport;
function getTransport() {
  if (transport !== undefined) return transport;
  transport = smtp.host && smtp.user
    ? nodemailer.createTransport({
        host: smtp.host, port: smtp.port, secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass },
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
      })
    : null;
  return transport;
}

// Без настроенной почты в разработке письмо печатается в консоль сервера (чтобы можно было пройти подтверждение),
// в production без SMTP отправка завершается ошибкой.
async function sendMail({ to, subject, text, html }) {
  const t = getTransport();
  if (!t) {
    if (isProd) throw new Error('SMTP не настроен (GMAIL_USER / GMAIL_APP_PASSWORD или SMTP_*)');
    console.log(`\n[ПИСЬМО В КОНСОЛЬ] Кому: ${to}\nТема: ${subject}\n${text}\n`);
    return { dev: true };
  }
  await t.sendMail({ from: smtp.from || smtp.user, to, subject, text, html });
  return { dev: false };
}

module.exports = { sendMail, mailConfigured: () => !!getTransport() };
