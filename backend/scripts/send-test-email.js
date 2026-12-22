/*
 * Checks the SMTP settings in backend/.env by sending one test email:
 *   npm run email:test -- you@example.com
 */
import 'dotenv/config'

import { mailConfig, sendMail } from '../src/services/mailer.js'

const to = process.argv[2]
if (!to) {
  console.error('Usage: npm run email:test -- you@example.com')
  process.exit(1)
}

const config = mailConfig()
if (config.mode === 'off') {
  console.error('Email is off: set SMTP_HOST (and MAIL_FROM) in backend/.env first.')
  process.exit(1)
}

try {
  const result = await sendMail({
    to,
    subject: 'EMS · Test email',
    text: `This is a test from EMS. If you can read it, email notifications will work.\n\n${config.appUrl}\n`,
  }, config)
  console.log(result.sent ? `Sent to ${to} through ${config.host}:${config.port}.` : 'Printed above (SMTP_HOST=console), not sent.')
} catch (error) {
  console.error(`Could not send: ${error.message}`)
  process.exit(1)
}
