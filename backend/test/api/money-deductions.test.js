import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { DEMO_PASSWORD, startApi } from './harness.js'


// currency, number format and company payroll deductions
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('currency, number format and company payroll deductions', async () => {
  // End-to-end check of currency settings and company payroll deductions (throwaway server).
  const BASE = api.root
  const PASSWORD = DEMO_PASSWORD
  let failures = 0
  const check = (label, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra !== '' ? `  (${extra})` : ''}`)
    if (!ok) failures += 1
  }
  async function login(email) {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe' },
      body: JSON.stringify({ email, password: PASSWORD }),
    })
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    return (path, { method = 'GET', body } = {}) =>
      fetch(`${BASE}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe', cookie }, body: body ? JSON.stringify(body) : undefined })
        .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
  }
  const admin = await login('neha.kapoor@acme-demo.in')
  const employee = await login('priya.sharma@acme-demo.in')

  // --- money format
  check('session carries the money format (INR, en-IN)', JSON.stringify((await employee('/auth/me')).body.data?.company) === '{"currency":"INR","numberLocale":"en-IN"}', JSON.stringify((await employee('/auth/me')).body.data?.company))
  check('unknown currency refused', (await admin('/settings', { method: 'PUT', body: { currency: 'BTC' } })).status === 400)
  check('unknown number format refused', (await admin('/settings', { method: 'PUT', body: { numberLocale: 'xx-XX' } })).status === 400)
  check('employee cannot change money settings', (await employee('/settings', { method: 'PUT', body: { currency: 'USD' } })).status === 403)
  check('switch to USD / en-US', (await admin('/settings', { method: 'PUT', body: { currency: 'USD', numberLocale: 'en-US' } })).status === 200)
  check('everyone’s session now says USD', (await employee('/auth/me')).body.data?.company?.currency === 'USD')

  // server-written text uses it: a salary change's activity summary
  const people = (await admin('/employees?limit=100')).body.data
  const rahul = people.find((p) => p.name === 'Rahul Verma').employeeId
  const history = (await admin(`/salaries/employee/${rahul}`)).body.data
  const raise = await admin('/salaries', { method: 'POST', body: { employeeId: rahul, effectiveMonth: history.allowedMonths.to, reason: 'Increment', basic: 125000 } })
  check('salary saved', raise.status === 201 || raise.status === 200, raise.body.message)
  const activity = (await admin('/activity?limit=5')).body.data ?? []
  const line = activity.find((a) => /Rahul/.test(a.summary) && /salary/i.test(a.summary))
  check('activity writes amounts in USD', /\$125,000/.test(line?.summary ?? ''), line?.summary)
  await admin(`/salaries/${raise.body.data?.entry?._id}`, { method: 'DELETE' })

  // --- company deductions
  const months = (await admin('/payroll/months')).body.data
  const open = months.find((m) => !m.hasPayroll && !m.future) ?? months[0]
  const monthLabel = open.month ?? open.label ?? open
  const generated = await admin('/payroll/generate', { method: 'POST', body: { month: monthLabel } })
  check(`generate Draft payroll for ${monthLabel}`, generated.status === 200 || generated.status === 201, generated.body.message)
  const before = (await admin(`/payroll?month=${encodeURIComponent(monthLabel)}&limit=100`)).body.data
  const processedBefore = (await admin('/payroll?status=Processed&limit=200')).body.data
  const draft = before.find((r) => r.status === 'Draft' && r.basic >= 20000)
  check('a Draft payslip to watch', Boolean(draft), draft && `${draft.employeeName} net ${draft.net}`)

  const bad = await admin('/settings', { method: 'PUT', body: { deductionRules: [{ name: 'PF', kind: 'percent', value: 120, base: 'basic' }] } })
  check('a 120% rule is refused with a clear message', bad.status === 400 && /at most 100/.test(bad.body.message), bad.body.message)

  const rules = [
    { name: 'Provident Fund', kind: 'percent', value: 12, base: 'basic', cap: 1800 },
    { name: 'Professional tax', kind: 'fixed', value: 200 },
  ]
  const saved = await admin('/settings', { method: 'PUT', body: { deductionRules: rules } })
  check('rules saved; unpaid payslips recalculated', saved.status === 200 && saved.body.recalculated?.updated >= before.length, `${saved.body.message}`)

  const slip = async (id) => (await admin(`/payroll?month=${encodeURIComponent(monthLabel)}&limit=100`)).body.data.find((r) => r._id === id)
  const after = await slip(draft._id)
  check('payslip lists both company deductions', JSON.stringify(after.breakdown.statutory) === '[{"name":"Provident Fund","amount":1800},{"name":"Professional tax","amount":200}]' || after.breakdown.statutory?.length === 2, JSON.stringify(after.breakdown.statutory))
  check('net went down by exactly the company deductions', after.net === draft.net - after.breakdown.statutoryTotal && after.breakdown.statutoryTotal > 0, `${draft.net} → ${after.net}`)
  check('basic + allowances − deductions = net', after.basic + after.allowances - after.deductions === after.net)

  const processedAfter = (await admin('/payroll?status=Processed&limit=200')).body.data
  const unchanged = processedBefore.every((p) => processedAfter.find((q) => q._id === p._id)?.net === p.net)
  check('processed payslips did not change', unchanged && processedBefore.length > 0, `${processedBefore.length} processed`)

  const same = await admin('/settings', { method: 'PUT', body: { deductionRules: rules } })
  check('saving the same rules recalculates nothing', same.body.recalculated === null, JSON.stringify(same.body.recalculated))

  const cleared = await admin('/settings', { method: 'PUT', body: { deductionRules: [] } })
  const back = await slip(draft._id)
  check('removing the rules restores the net', back.net === draft.net && back.breakdown.statutory.length === 0, `${cleared.body.message} net ${back.net}`)

  await admin('/settings', { method: 'PUT', body: { currency: 'INR', numberLocale: 'en-IN' } })
  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)
})
