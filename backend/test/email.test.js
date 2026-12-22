import { test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'

import { addressOf, buildMessage, encodeHeader, mailConfig, mayAuthenticate, sendMail } from '../src/services/mailer.js'
import { composeEmail, emailRecipients } from '../src/services/emailNotifications.js'

const users = [
  { _id: 'u1', name: 'Neha Admin', email: 'neha@x.in', role: 'admin' },
  { _id: 'u2', name: 'Arjun Manager', email: 'arjun@x.in', role: 'manager' },
  { _id: 'u3', name: 'Priya', email: 'priya@x.in', role: 'employee', employeeId: 'EMP002' },
  { _id: 'u4', name: 'Off Manager', email: 'off@x.in', role: 'manager', emailNotifications: false },
]
const leaveApproved = {
  type: 'leave.approved',
  employeeId: 'EMP002',
  actorId: 'u2',
  link: '/leave',
  notify: { title: 'Leave approved', message: 'Priya’s 2 days of Casual leave was approved.' },
}

test('config: off without SMTP_HOST, console mode, port follows SMTP_SECURE', () => {
  assert.equal(mailConfig({}).mode, 'off')
  assert.equal(mailConfig({ SMTP_HOST: 'console' }).mode, 'console')
  assert.equal(mailConfig({ SMTP_HOST: 'smtp.x.in' }).port, 587)
  assert.equal(mailConfig({ SMTP_HOST: 'smtp.x.in', SMTP_SECURE: 'true' }).port, 465)
  assert.equal(mailConfig({ APP_URL: 'https://ems.x.in/' }).appUrl, 'https://ems.x.in')
})

test('recipients: the person, HR who may see it, never the actor or people who opted out', () => {
  const list = emailRecipients(leaveApproved, users)
  const byEmail = Object.fromEntries(list.map((item) => [item.user.email, item]))
  assert.deepEqual(Object.keys(byEmail).sort(), ['neha@x.in', 'priya@x.in'])
  assert.equal(byEmail['priya@x.in'].subject, 'Your leave was approved')
  assert.equal(byEmail['priya@x.in'].link, '/me')
  assert.equal(byEmail['neha@x.in'].subject, 'Leave approved')
})

test('recipients: managers never get payroll emails; employees never get the HR inbox', () => {
  const payroll = { type: 'payroll.generated', employeeId: '', link: '/payroll', notify: { title: 'Payroll generated', message: '14 payslips' } }
  assert.deepEqual(emailRecipients(payroll, users).map((item) => item.user.email), ['neha@x.in'])
  const hire = { type: 'employees.created', employeeId: 'EMP002', link: '/employees', notify: { title: 'New employee', message: 'x' } }
  assert.ok(!emailRecipients(hire, users).some((item) => item.user.role === 'employee'))
  assert.deepEqual(emailRecipients({ ...hire, notify: null }, users), [], 'no notification, no email')
})

test('the email: escaped HTML, plain text, link into the app', () => {
  const email = composeEmail(
    { user: users[2], subject: 'Your leave was approved', message: 'Rock & <roll>', link: '/me' },
    { appUrl: 'https://ems.x.in' },
  )
  assert.equal(email.to, 'priya@x.in')
  assert.equal(email.subject, 'EMS · Your leave was approved')
  assert.match(email.text, /Open in EMS: https:\/\/ems\.x\.in\/me/)
  assert.match(email.html, /Rock &amp; &lt;roll&gt;/)
})

test('message building: encoded subject, base64 parts, CRLF', () => {
  assert.equal(encodeHeader('Plain subject'), 'Plain subject')
  assert.equal(encodeHeader('Payslip · ₹'), `=?UTF-8?B?${Buffer.from('Payslip · ₹').toString('base64')}?=`)
  assert.equal(addressOf('EMS <hr@x.in>'), 'hr@x.in')
  const message = buildMessage({ from: 'EMS <hr@x.in>', to: 'p@x.in', subject: 'Hi', text: 'Hello', id: 'abc' })
  assert.match(message, /^From: EMS <hr@x\.in>\r\nTo: p@x\.in\r\nSubject: Hi\r\n/)
  assert.match(message, /Message-ID: <abc@x\.in>/)
  assert.match(message, new RegExp(Buffer.from('Hello').toString('base64')))
  assert.ok(!/[^\r]\n/.test(message), 'every line ends in CRLF')
})

test('a password is only sent encrypted, or to this machine', () => {
  assert.equal(mayAuthenticate(true, 'smtp.x.in'), true)
  assert.equal(mayAuthenticate(false, 'smtp.x.in'), false)
  assert.equal(mayAuthenticate(false, 'localhost'), true)
})

/* A tiny SMTP server that records what it is sent. */
function fakeSmtp() {
  const seen = []
  const server = net.createServer((socket) => {
    let data = false
    let body = ''
    socket.write('220 fake ESMTP\r\n')
    socket.on('data', (chunk) => {
      for (const line of chunk.toString().split('\r\n')) {
        if (data) {
          if (line === '.') { data = false; seen.push({ data: body }); socket.write('250 queued\r\n') } else body += `${line}\r\n`
          continue
        }
        if (!line) continue
        seen.push(line)
        if (/^EHLO/.test(line)) socket.write('250-fake\r\n250-AUTH PLAIN\r\n250 OK\r\n')
        else if (/^AUTH PLAIN/.test(line)) socket.write('235 ok\r\n')
        else if (/^MAIL FROM/.test(line)) socket.write('250 ok\r\n')
        else if (/^RCPT TO:<nobody@/.test(line)) socket.write('550 no such user\r\n')
        else if (/^RCPT TO/.test(line)) socket.write('250 ok\r\n')
        else if (line === 'DATA') { data = true; socket.write('354 go\r\n') }
        else if (line === 'QUIT') { socket.write('221 bye\r\n'); socket.end() }
      }
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, seen, port: server.address().port })))
}

test('sends through an SMTP server: login, envelope, dot-stuffed body; refusals become errors', async () => {
  const { server, seen, port } = await fakeSmtp()
  const config = mailConfig({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'EMS <hr@x.in>' })
  try {
    const result = await sendMail({ to: 'priya@x.in', subject: 'Hello', text: 'Line one' }, config)
    assert.deepEqual(result, { sent: true })
    assert.ok(seen.includes(`AUTH PLAIN ${Buffer.from('\0u\0p').toString('base64')}`))
    assert.ok(seen.includes('MAIL FROM:<hr@x.in>'))
    assert.ok(seen.includes('RCPT TO:<priya@x.in>'))
    assert.match(seen.find((item) => item.data).data, /Subject: Hello/)

    await assert.rejects(sendMail({ to: 'nobody@x.in', subject: 'x', text: 'x' }, config), /550 no such user/)
    await assert.rejects(sendMail({ to: 'not an address', subject: 'x', text: 'x' }, config), /Not an email address/)
  } finally {
    server.close()
  }
})

test('email off: nothing is sent', async () => {
  assert.deepEqual(await sendMail({ to: 'p@x.in', subject: 'x', text: 'x' }, mailConfig({})), { sent: false, reason: 'off' })
})
