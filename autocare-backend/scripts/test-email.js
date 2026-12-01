// Run with: npm run test-email -- you@example.com
// Sends one test email using the settings in .env, so you can fix email problems
// before trying "Forgot password" in the app.
import { config } from '../src/config.js';
import { createMailer, mailService } from '../src/mailer.js';
import { resetCodeEmail } from '../src/emailTemplates.js';

const to = process.argv[2];
if (!to || !/^\S+@\S+\.\S+$/.test(to)) {
  console.error('Usage: npm run test-email -- you@example.com');
  process.exit(1);
}

function hint(err) {
  const text = `${err.code || ''} ${err.message}`;
  if (/^Set /.test(err.message)) return ''; // the message already says which setting is missing
  if (/Mailjet/.test(text)) {
    if (/HTTP 401/.test(text)) return 'Mailjet refused the keys. Copy MAILJET_API_KEY and MAILJET_SECRET_KEY again from Mailjet (Account settings, API keys).';
    return 'Make sure MAIL_FROM uses a sender address you validated in Mailjet (Account settings, Senders & domains). A new Mailjet account may also need to be activated before it sends.';
  }
  if (/Brevo/.test(text)) return 'Brevo refused the API key or the sender. Check BREVO_API_KEY and make sure MAIL_FROM is a sender you verified in Brevo.';
  if (/EAUTH|535|Invalid login|Username and Password not accepted/i.test(text)) return 'The email server refused the login. For Gmail, use an App Password (it needs 2-Step Verification), not your normal password, and put it in SMTP_PASS.';
  if (/ETIMEDOUT|ECONNECTION|ESOCKET|ECONNREFUSED|ENOTFOUND/i.test(text)) return 'Could not reach the email server. Check SMTP_HOST and SMTP_PORT. On Render\'s free plan SMTP ports are blocked, so use Brevo or Mailjet there instead.';
  if (/nodemailer/i.test(text)) return 'Run: npm install';
  return '';
}

const service = mailService(config.mail);
const sendMail = createMailer({ ...config.mail, isProduction: false });

try {
  await sendMail(resetCodeEmail({ to, name: 'there', otp: '123456', minutes: 10 }));
  if (!service) {
    console.log('Email is not set up in .env, so the message above was only printed, not sent.');
  } else {
    console.log(`Sent with ${service}. Check the inbox of ${to} (and the spam folder).`);
  }
} catch (err) {
  console.error(`Could not send: ${err.message}`);
  const tip = hint(err);
  if (tip) console.error(`Hint: ${tip}`);
  process.exitCode = 1;
}
