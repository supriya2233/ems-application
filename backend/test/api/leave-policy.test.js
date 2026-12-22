import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { DEMO_PASSWORD, startApi } from './harness.js'


// leave over the balance: block, admins approve, unpaid
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('leave over the balance: block, admins approve, unpaid', async () => {
  // End-to-end check of the "over the balance" leave policy against a throwaway demo server.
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
      fetch(`${BASE}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe', cookie },
        body: body ? JSON.stringify(body) : undefined,
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
  }

  const admin = await login('neha.kapoor@acme-demo.in')
  const manager = await login('arjun.mehta@acme-demo.in')
  const employee = await login('priya.sharma@acme-demo.in')
  const me = (await employee('/auth/me')).body
  const priya = me.employee?.employeeId ?? me.data?.employee?.employeeId
  check('logged in as an employee with a record', Boolean(priya), priya)

  const setPolicy = (overBalancePolicy) => admin('/settings', { method: 'PUT', body: { overBalancePolicy } })
  // A working-day calendar in a future month (the seed adds no holidays).
  const Y = new Date().getUTCFullYear() + 1
  const firstMonday = (month) => {
    const date = new Date(Date.UTC(Y, month, 1))
    while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1)
    return date
  }
  const dayFrom = (start) => (offset) => new Date(start.getTime() + offset * 86400000).toISOString().slice(0, 10)
  const d = dayFrom(firstMonday(2))
  // 15 working days in March next year: Casual allows 12 → 3 over (a fresh year, no other leave).
  const request = { type: 'Casual', from: d(0), to: d(18), reason: 'Long trip home' }

  // --- setting
  check('employee cannot change the policy', (await employee('/settings', { method: 'PUT', body: { overBalancePolicy: 'unpaid' } })).status === 403)
  check('unknown policy refused', (await setPolicy('sometimes')).status === 400)
  check('default is admin', (await admin('/settings')).body.data?.overBalancePolicy === 'admin', (await admin('/settings')).body.data?.overBalancePolicy)

  // --- block
  check('policy → block', (await setPolicy('block')).status === 200)
  const blockedPreview = (await employee('/leaves/preview', { method: 'POST', body: request })).body.data
  check('preview: block shows an error', /doesn’t allow/.test(blockedPreview.error) && blockedPreview.overBy === 3, `${blockedPreview.days} days, over ${blockedPreview.overBy}: ${blockedPreview.error}`)
  const blocked = await employee('/leaves', { method: 'POST', body: request })
  check('block: request over the balance refused', blocked.status === 409, blocked.body.message)
  const fits = await employee('/leaves', { method: 'POST', body: { ...request, to: d(1) } })
  check('block: a request within the balance still works', fits.status === 201)
  await employee(`/leaves/${fits.body.data._id}/cancel`, { method: 'POST' })

  // --- admin
  check('policy → admin', (await setPolicy('admin')).status === 200)
  const pending = await employee('/leaves', { method: 'POST', body: request })
  check('admin: request over the balance can be sent', pending.status === 201, pending.body.message)
  const id = pending.body.data?._id
  const inbox = (await manager('/approvals')).body.data.find((item) => item.id === id)
  check('inbox flags it: 3 days, admin policy', inbox?.overBalance?.policy === 'admin' && inbox.overBalance.days === 3, JSON.stringify(inbox?.overBalance))
  check('inbox warning says only an admin', inbox?.warnings.some((w) => /Only an admin/.test(w)))
  const managerTry = await manager(`/leaves/${id}/approve`, { method: 'POST' })
  check('admin: a manager cannot approve it', managerTry.status === 409 && /Only an admin/.test(managerTry.body.message), managerTry.body.message)
  const adminTry = await admin(`/leaves/${id}/approve`, { method: 'POST' })
  check('admin: an admin can approve it, all days paid', adminTry.status === 200 && adminTry.body.data.unpaidDates.length === 0)
  await admin(`/leaves/${id}/cancel`, { method: 'POST' })

  // --- unpaid
  check('policy → unpaid', (await setPolicy('unpaid')).status === 200)
  const second = await employee('/leaves', { method: 'POST', body: request })
  const unpaid = await manager(`/leaves/${second.body.data._id}/approve`, { method: 'POST' })
  const dates = unpaid.body.data?.unpaidDates ?? []
  check('unpaid: a manager can approve it', unpaid.status === 200, unpaid.body.message)
  check('unpaid: the last 3 days are unpaid', dates.join(',') === [d(16), d(17), d(18)].join(','), dates.join(','))
  check('unpaid: message says so', /last 3 days are unpaid/.test(unpaid.body.message), unpaid.body.message)
  const balance = (await employee(`/leaves/balances/${priya}?year=${Y}`)).body.data.find((b) => b.type === 'Casual')
  check('balance: 12 used, 0 left, 3 unpaid', balance.used === 12 && balance.remaining === 0 && balance.unpaid === 3, JSON.stringify(balance))

  // --- payroll deducts them (preview only, nothing saved)
  const preview = await admin('/payroll/generate', { method: 'POST', body: { month: `${Y}-03`, preview: true } })
  const row = preview.body.data?.rows?.find((r) => r.employeeId === priya)
  check('payroll: March next year deducts 3 unpaid days', row?.breakdown?.unpaidDays === 3, preview.status !== 200 ? preview.body.message : JSON.stringify(row?.breakdown ?? row?.state))

  // --- changing the setting is not retroactive
  await setPolicy('block')
  const after = (await admin(`/leaves/${second.body.data._id}`)).body.data
  check('setting change leaves approved leave alone', after.status === 'Approved' && after.unpaidDates.length === 3)

  // --- editing an approved leave re-applies the rules (block now): extend it → refused
  const extend = await admin(`/leaves/${second.body.data._id}`, { method: 'PUT', body: { to: d(21) } })
  check('editing approved leave beyond the balance under block is refused', extend.status === 409, extend.body.message)

  // --- browser can't set unpaidDates itself
  await setPolicy('admin')
  const sneaky = await employee('/leaves', { method: 'POST', body: { type: 'Annual', from: d(63), to: d(64), reason: 'x', unpaidDates: [d(63)] } })
  check('unpaidDates cannot be sent by the browser', sneaky.status === 201 && sneaky.body.data.unpaidDates.length === 0)

  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)
})
