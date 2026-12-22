import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { DEMO_PASSWORD, startApi } from './harness.js'


// salary history and payroll from salaries
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('salary history and payroll from salaries', async () => {
  // End-to-end check of salary history + payroll against a throwaway demo server.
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

  const people = (await admin('/employees?limit=100')).body.data
  const idOf = (name) => people.find((p) => p.name === name).employeeId
  const priya = idOf('Priya Sharma')
  const rahul = idOf('Rahul Verma')
  const ananya = idOf('Ananya Rao')

  // --- permissions
  check('manager cannot see salaries', (await manager(`/salaries/employee/${rahul}`)).status === 403)
  check('employee sees own salary', (await employee(`/salaries/employee/${priya}`)).status === 200)
  check('employee cannot see someone else', (await employee(`/salaries/employee/${rahul}`)).status === 403)
  check('employee cannot add a salary', (await employee('/salaries', { method: 'POST', body: { employeeId: priya } })).status === 403)
  check('manager cannot add a salary', (await manager('/salaries', { method: 'POST', body: { employeeId: priya } })).status === 403)

  // --- history shape from the seed
  const priyaHistory = (await admin(`/salaries/employee/${priya}`)).body.data
  check('Priya: 2 entries, current is the promotion', priyaHistory.history.length === 2 && priyaHistory.current?.reason === 'Promotion', priyaHistory.history.map((e) => `${e.effectiveMonth} ${e.reason} ${e.basic}`).join(' | '))
  check('Priya: change shows +% vs starting pay', priyaHistory.current?.change?.percent > 0, priyaHistory.current?.change?.percent)
  check('Priya: entries with payslips not deletable', priyaHistory.history.every((e) => e.deletable === false))
  const rahulHistory = (await admin(`/salaries/employee/${rahul}`)).body.data
  const upcoming = rahulHistory.history[0]
  check('Rahul: next month raise is upcoming and deletable', upcoming.upcoming === true && upcoming.deletable === true && rahulHistory.current.basic === 82000, `${upcoming.effectiveMonth} ${upcoming.basic}`)
  check('allowed months start after the last paid month', rahulHistory.allowedMonths.from > rahulHistory.lastProcessedMonth, JSON.stringify(rahulHistory.allowedMonths))

  // --- payslips come from salaries (last month's processed record = current salary)
  const rahulSlips = (await admin(`/payroll?employeeId=${rahul}&limit=10`)).body.data
  check('Rahul payslips use salary basic 82000', rahulSlips.length === 2 && rahulSlips.every((s) => s.basic === 82000), rahulSlips.map((s) => `${s.month} ${s.basic} ${s.status}`).join(' | '))

  // --- rules: into a paid month, same month without Correction, bad numbers
  const lastPaid = rahulHistory.lastProcessedMonth
  const into = await admin('/salaries', { method: 'POST', body: { employeeId: rahul, effectiveMonth: lastPaid, reason: 'Increment', basic: 90000 } })
  check('cannot start in a paid month', into.status === 400 && /already been paid/.test(into.body.message), into.body.message)
  const same = await admin('/salaries', { method: 'POST', body: { employeeId: rahul, effectiveMonth: upcoming.effectiveMonth, reason: 'Increment', basic: 90000 } })
  check('same month needs Correction', same.status === 400 && /Correction/.test(same.body.message))
  const money = await admin('/salaries', { method: 'POST', body: { employeeId: rahul, effectiveMonth: upcoming.effectiveMonth, reason: 'Correction', basic: 'lots' } })
  check('non-number basic refused', money.status === 400, money.body.message)
  const operator = await admin('/salaries', { method: 'POST', body: { employeeId: { $ne: 'x' }, effectiveMonth: upcoming.effectiveMonth, reason: 'Correction', basic: 1 } })
  check('operator as employeeId → 404, not a match', operator.status === 404)

  // --- Correction for the upcoming month replaces it
  const corr = await admin('/salaries', { method: 'POST', body: { employeeId: rahul, effectiveMonth: upcoming.effectiveMonth, reason: 'Correction', basic: 89000, allowances: 12000, deductions: 7100, note: 'Typo: agreed 89,000' } })
  check('Correction saved', corr.status === 201, corr.body.message)
  const afterCorr = (await admin(`/salaries/employee/${rahul}`)).body.data
  check('corrected entry marked, correction is newest', afterCorr.history[0].basic === 89000 && afterCorr.history[1].corrected === true)

  // --- delete: upcoming ok, paid one refused
  const delOk = await admin(`/salaries/${afterCorr.history[0]._id}`, { method: 'DELETE' })
  check('delete an unpaid-from entry', delOk.status === 200)
  const paidEntry = afterCorr.history.find((e) => e.current)
  const delNo = await admin(`/salaries/${paidEntry._id}`, { method: 'DELETE' })
  check('delete refused once payslips exist', delNo.status === 409, delNo.body.message)

  // --- Draft payslips follow a salary change; Pending goes back to Draft
  const months = (await admin('/payroll/months')).body.data
  const thisMonth = months.find((m) => !rahulSlips.some((s) => s.month === m) && m !== months[0]) ?? months[1]
  const preview = (await admin('/payroll/generate', { method: 'POST', body: { month: thisMonth, preview: true } })).body.data
  check(`preview for ${thisMonth} uses salary source`, preview.rows.filter((r) => r.state === 'ready').every((r) => /from/.test(r.salarySource)), preview.rows.find((r) => r.state === 'ready')?.salarySource)
  const gen = await admin('/payroll/generate', { method: 'POST', body: { month: thisMonth } })
  check('generate created drafts', gen.status === 201 && gen.body.data.created.length > 0, gen.body.message)
  const ananyaSlip = gen.body.data.created.find((s) => s.employeeId === ananya)
  await admin(`/payroll/${ananyaSlip._id}`, { method: 'PUT', body: { status: 'Pending' } })
  const thisKey = (await admin(`/salaries/employee/${ananya}`)).body.data.allowedMonths.from
  const raise = await admin('/salaries', { method: 'POST', body: { employeeId: ananya, effectiveMonth: thisKey, reason: 'Increment', basic: 66000, allowances: 9000, deductions: 4800 } })
  check('raise recalculated 1 unpaid payslip', raise.status === 201 && raise.body.data.recalculated.length === 1, raise.body.message)
  const slipAfter = (await admin(`/payroll?employeeId=${ananya}&month=${encodeURIComponent(thisMonth)}`)).body.data[0]
  check('payslip now 66000 and back to Draft', slipAfter.basic === 66000 && slipAfter.status === 'Draft', `${slipAfter.basic} ${slipAfter.status}`)

  // --- payslip amounts can't be edited by hand; hand-made payslips gone
  const edit = await admin(`/payroll/${slipAfter._id}`, { method: 'PUT', body: { basic: 1, net: 1, status: 'Pending' } })
  check('PUT ignores amounts, changes status only', edit.body.data?.basic === 66000 && edit.body.data?.status === 'Pending', `${edit.body.data?.basic} ${edit.body.data?.status}`)
  const handMade = await admin('/payroll', { method: 'POST', body: { employeeId: ananya, month: 'January 2020', basic: 1 } })
  check('POST /payroll (hand-made) is gone', handMade.status === 404, handMade.status)

  // --- someone with no salary shows needs-salary, and Set salary unblocks them
  const newbie = (await admin('/employees', { method: 'POST', body: { name: 'Test Newbie', email: 'test.newbie@acme-demo.in', role: 'Tester', department: 'Engineering', joiningDate: new Date().toISOString().slice(0, 10) } })).body.data
  const nextMonth = months[0]
  const pv = (await admin('/payroll/generate', { method: 'POST', body: { month: nextMonth, preview: true } })).body.data
  check('new joiner needs a salary', pv.rows.find((r) => r.employeeId === newbie.employeeId)?.state === 'needs-salary', pv.rows.find((r) => r.employeeId === newbie.employeeId)?.reason)
  await admin('/salaries', { method: 'POST', body: { employeeId: newbie.employeeId, effectiveMonth: new Date().toISOString().slice(0, 7), reason: 'Joining', basic: 40000 } })
  const pv2 = (await admin('/payroll/generate', { method: 'POST', body: { month: nextMonth, preview: true } })).body.data
  check('after Set salary they are ready', pv2.rows.find((r) => r.employeeId === newbie.employeeId)?.state === 'ready')
  const delEmp = await admin(`/employees/${newbie._id}`, { method: 'DELETE' })
  check('employee with a salary counts as history (no delete)', delEmp.status === 409 && delEmp.body.details?.salary === 1, JSON.stringify(delEmp.body.details))

  // --- activity: admin sees salary entries, manager doesn't
  const act = (await admin('/activity?limit=20')).body.data
  const salaryActs = act.filter((e) => /salary/.test(e.action))
  check('admin activity has salary entries by Neha', salaryActs.length >= 3 && salaryActs.every((e) => e.actor === 'Neha Kapoor'), salaryActs[0]?.summary)
  const mAct = (await manager('/activity?limit=50')).body.data
  check('manager activity has no salary entries', !mAct.some((e) => /salary/.test(e.action)))

  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)
})
