import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'


import { DEMO_PASSWORD, startApi } from './harness.js'
import net from 'node:net'

// A fake SMTP server in this process: every email it receives lands in `inbox`.
const inbox = []
const sink = net.createServer((socket) => {
  let data = false
  let body = ''
  let rcpt = ''
  let pending = ''
  socket.write('220 sink\r\n')
  socket.on('data', (chunk) => {
    pending += chunk.toString()
    const lines = pending.split('\r\n')
    pending = lines.pop()
    for (const line of lines) {
      if (data) {
        if (line === '.') {
          data = false
          const subject = (body.match(/^Subject: (.*)$/m) || [])[1] || ''
          inbox.push({ to: rcpt, subject: subject.replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (_, b) => Buffer.from(b, 'base64').toString()) })
          body = ''
          socket.write('250 queued\r\n')
        } else body += `${line}\r\n`
        continue
      }
      if (/^EHLO/.test(line)) socket.write('250-sink\r\n250 OK\r\n')
      else if (/^RCPT TO:<(.*)>/.test(line)) { rcpt = line.match(/<(.*)>/)[1]; socket.write('250 ok\r\n') }
      else if (line === 'DATA') { data = true; socket.write('354 go\r\n') }
      else if (line === 'QUIT') { socket.write('221 bye\r\n'); socket.end() }
      else if (line) socket.write('250 ok\r\n')
    }
  })
})
await new Promise((resolve) => sink.listen(0, '127.0.0.1', resolve))
after(() => sink.close())

// email notifications: who gets what
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi({ env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(sink.address().port), MAIL_FROM: 'EMS <hr@acme-demo.in>', APP_URL: 'http://localhost:5173' } }) })
after(async () => { await api.close() })

test('email notifications: who gets what', async () => {
  // End-to-end check of email notifications (throwaway server + fake SMTP sink).
  const BASE = api.root
  const PASSWORD = DEMO_PASSWORD
  let failures = 0
  const check = (label, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra !== '' ? `  (${extra})` : ''}`)
    if (!ok) failures += 1
  }
  async function login(email) {
    const res = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe' }, body: JSON.stringify({ email, password: PASSWORD }) })
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    return (path, { method = 'GET', body } = {}) =>
      fetch(`${BASE}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe', cookie }, body: body ? JSON.stringify(body) : undefined })
        .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
  }
  // A working-day calendar in a future month (the seed adds no holidays).
  const Y = new Date().getUTCFullYear() + 1
  const firstMonday = (month) => {
    const date = new Date(Date.UTC(Y, month, 1))
    while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1)
    return date
  }
  const dayFrom = (start) => (offset) => new Date(start.getTime() + offset * 86400000).toISOString().slice(0, 10)
  const f = dayFrom(firstMonday(1))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const mails = async () => { await wait(1500); return inbox.splice(0) }

  const admin = await login('neha.kapoor@acme-demo.in')
  const manager = await login('arjun.mehta@acme-demo.in')
  const employee = await login('priya.sharma@acme-demo.in')
  const users = (await admin('/users')).body.data
  const hr = users.filter((u) => u.active && u.role !== 'employee').map((u) => u.email).sort()
  const priyaEmail = 'priya.sharma@acme-demo.in'
  await mails()

  check('session says email is available', (await employee('/auth/me')).body.data?.features?.email === true)

  // 1. employee asks for leave → the HR inbox gets it, the employee doesn't
  const req = await employee('/leaves', { method: 'POST', body: { type: 'Casual', from: f(0), to: f(1), reason: 'Family' } })
  let got = await mails()
  check('leave request: emailed to every active admin and manager', JSON.stringify(got.map((m) => m.to).sort()) === JSON.stringify(hr), got.map((m) => m.to).join(', '))
  check('leave request: subject is the notification title', got.every((m) => m.subject === 'EMS · Leave request to review'), got[0]?.subject)
  check('leave request: not emailed to the person who asked', !got.some((m) => m.to === priyaEmail))

  // 2. manager approves → Priya gets a personal email, the manager doesn't
  await manager(`/leaves/${req.body.data._id}/approve`, { method: 'POST' })
  got = await mails()
  const priyaMail = got.find((m) => m.to === priyaEmail)
  check('approval: Priya gets “Your leave was approved”', priyaMail?.subject === 'EMS · Your leave was approved', priyaMail?.subject)
  check('approval: the approving manager is not emailed', !got.some((m) => m.to === 'arjun.mehta@acme-demo.in'))
  check('approval: admins are emailed', got.some((m) => m.to === 'neha.kapoor@acme-demo.in'))

  // 3. Priya switches emails off → nothing for her
  const off = await employee('/auth/preferences', { method: 'PUT', body: { emailNotifications: false } })
  check('Priya can switch email off', off.status === 200 && off.body.data.user.emailNotifications === false, off.body.message)
  check('bad preference value refused', (await employee('/auth/preferences', { method: 'PUT', body: { emailNotifications: 'no' } })).status === 400)
  const req2 = await employee('/leaves', { method: 'POST', body: { type: 'Casual', from: f(7), to: f(7), reason: 'Errand' } })
  await mails()
  await manager(`/leaves/${req2.body.data._id}/reject`, { method: 'POST', body: { note: 'Busy week' } })
  got = await mails()
  check('switched off: Priya gets no email', !got.some((m) => m.to === priyaEmail) && got.length > 0, got.map((m) => `${m.to}: ${m.subject}`).join(' | '))
  await employee('/auth/preferences', { method: 'PUT', body: { emailNotifications: true } })

  // 4. payroll notifications go to admins only, never managers
  const months = (await admin('/payroll/months')).body.data
  const month = months[0]
  await admin('/payroll/generate', { method: 'POST', body: { month } })
  got = await mails()
  const managers = users.filter((u) => u.role === 'manager').map((u) => u.email)
  check('payroll: no manager emailed, and not the admin who generated it', !got.some((m) => managers.includes(m.to) || m.to === 'neha.kapoor@acme-demo.in'), `${got.length} email(s)`)
  // …but a processed payslip reaches its employee
  const slips = (await admin(`/payroll?month=${encodeURIComponent(month)}&limit=100`)).body.data
  const priyaSlip = slips.find((s) => s.employeeId === 'EMP002')
  await admin(`/payroll/${priyaSlip._id}`, { method: 'PUT', body: { status: 'Processed' } })
  got = await mails()
  check('processed payslip: Priya gets “Your payslip is ready”', got.some((m) => m.to === priyaEmail && m.subject === 'EMS · Your payslip is ready'), got.map((m) => `${m.to}: ${m.subject}`).join(' | '))
  check('processed payslip: managers not emailed', !got.some((m) => managers.includes(m.to)))

  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)
})
