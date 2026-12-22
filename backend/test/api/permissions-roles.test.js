import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { DEMO_PASSWORD, startApi } from './harness.js'


// sign-in, roles, CSRF and field allowlists end to end
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('sign-in, roles, CSRF and field allowlists end to end', async () => {
  // Probes the role rules against a running EMS backend (throwaway demo DB).
  const API = api.root
  const PASSWORD = DEMO_PASSWORD
  let failures = 0

  async function call(cookie, method, path, body, { csrf = true } = {}) {
    const headers = {}
    if (csrf) headers['X-Client-Id'] = 'probe'
    if (cookie) headers.Cookie = cookie
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const json = await res.json().catch(() => ({}))
    const set = res.headers.getSetCookie?.().find((c) => c.startsWith('ems_session=')) || ''
    return { status: res.status, json, cookie: set.split(';')[0], rawCookie: set }
  }

  function expect(label, actual, expected) {
    const ok = Array.isArray(expected) ? expected.includes(actual) : actual === expected
    if (!ok) failures++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${actual}${ok ? '' : ` (expected ${expected})`}`)
  }

  async function login(email) {
    const r = await call(null, 'POST', '/auth/login', { email, password: PASSWORD })
    expect(`login ${email}`, r.status, 200)
    return { cookie: r.cookie, info: r.json.data, raw: r.rawCookie }
  }

  // ---- anonymous ----
  expect('health is public', (await call(null, 'GET', '/health')).status, 200)
  expect('status is public', (await call(null, 'GET', '/auth/status')).json.data?.needsSetup, false)
  expect('employees need a session', (await call(null, 'GET', '/employees')).status, 401)
  expect('stream needs a session', (await call(null, 'GET', '/stream')).status, 401)
  expect('setup refused once set up', (await call(null, 'POST', '/auth/setup', { name: 'X', email: 'x@y.zz', password: 'longenough1' })).status, 409)
  expect('wrong password', (await call(null, 'POST', '/auth/login', { email: 'neha.kapoor@acme-demo.in', password: 'nope-nope' })).status, 401)
  expect('login without X-Client-Id (CSRF)', (await call(null, 'POST', '/auth/login', { email: 'a@b.cc', password: 'x' }, { csrf: false })).status, 403)

  const admin = await login('neha.kapoor@acme-demo.in')
  const manager = await login('arjun.mehta@acme-demo.in')
  const employee = await login('priya.sharma@acme-demo.in')
  console.log('     cookie:', admin.raw.replace(/=[^;]+;/, '=<token>;'))
  expect('admin permissions count', admin.info.permissions.length > 30, true)
  expect('employee linked record', employee.info.employee?.name, 'Priya Sharma')

  // ---- CSRF on a cookie session ----
  expect('POST with cookie but no X-Client-Id', (await call(admin.cookie, 'POST', '/tasks', { title: 't' }, { csrf: false })).status, 403)

  // ---- admin ----
  expect('admin payroll', (await call(admin.cookie, 'GET', '/payroll')).status, 200)
  expect('admin users', (await call(admin.cookie, 'GET', '/users')).json.count, 3)

  // ---- manager ----
  expect('manager employees', (await call(manager.cookie, 'GET', '/employees')).status, 200)
  expect('manager payroll list (own payslips only)', (await call(manager.cookie, 'GET', '/payroll')).json.data?.every((p) => p.employeeName === 'Arjun Mehta'), true)
  expect('manager payroll summary', (await call(manager.cookie, 'GET', '/payroll/summary')).status, 403)
  expect('manager settings write', (await call(manager.cookie, 'PUT', '/settings', { workingDays: [1, 2, 3, 4, 5] })).status, 403)
  expect('manager users', (await call(manager.cookie, 'GET', '/users')).status, 403)
  const analytics = (await call(manager.cookie, 'GET', '/analytics')).json.data
  expect('manager analytics payroll hidden', analytics.payroll, null)
  expect('manager analytics lastPayroll hidden', analytics.summary.lastPayroll, null)
  const reports = (await call(manager.cookie, 'GET', '/reports')).json.data.map((r) => r.id)
  expect('manager report catalog has no payroll', reports.includes('payroll'), false)
  expect('manager payroll report', (await call(manager.cookie, 'GET', '/reports/payroll')).status, 403)
  const act = (await call(manager.cookie, 'GET', '/activity?limit=100')).json.data
  expect('manager activity has no payroll', act.some((a) => a.module === 'payroll'), false)
  const notes = (await call(manager.cookie, 'GET', '/notifications?limit=200')).json.data
  expect('manager notifications have no payroll', notes.some((n) => n.type.startsWith('payroll.')), false)
  const priyaOverview = (await call(manager.cookie, 'GET', '/employees/EMP002/overview')).json.data
  expect('manager sees no payslips in a 360 profile', priyaOverview.payroll.length, 0)

  // ---- employee ----
  expect('employee employees list', (await call(employee.cookie, 'GET', '/employees')).status, 403)
  expect('employee dashboard', (await call(employee.cookie, 'GET', '/dashboard')).status, 403)
  const myLeaves = (await call(employee.cookie, 'GET', '/leaves')).json.data
  expect('employee leave list is own', myLeaves.length > 0 && myLeaves.every((l) => l.employeeId === 'EMP002'), true)
  const myPay = (await call(employee.cookie, 'GET', '/payroll')).json.data
  expect('employee payslips own + processed', myPay.length > 0 && myPay.every((p) => p.employeeId === 'EMP002' && p.status === 'Processed'), true)
  expect('employee own overview', (await call(employee.cookie, 'GET', '/employees/EMP002/overview')).status, 200)
  expect('employee other overview', (await call(employee.cookie, 'GET', '/employees/EMP003/overview')).status, 404)
  expect('employee other balances', (await call(employee.cookie, 'GET', '/leaves/balances/EMP003')).status, 403)
  expect('employee own balances', (await call(employee.cookie, 'GET', '/leaves/balances/EMP002')).status, 200)
  expect('employee announcements', (await call(employee.cookie, 'GET', '/announcements')).status, 200)
  expect('employee notifications', (await call(employee.cookie, 'GET', '/notifications')).status, 403)
  const myTasks = (await call(employee.cookie, 'GET', '/tasks')).json.data
  expect('employee tasks own', myTasks.every((t) => t.assigneeId === 'EMP002'), true)

  // Leave for someone else is forced to be their own.
  const next = new Date(Date.now() + 40 * 864e5)
  while ([0, 6].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1)
  const dayKey = next.toISOString().slice(0, 10)
  const filed = await call(employee.cookie, 'POST', '/leaves', { employeeId: 'EMP003', type: 'Casual', from: dayKey, to: dayKey, reason: 'probe', status: 'Approved' })
  expect('employee files leave', filed.status, 201)
  expect('…for themselves, whatever was sent', filed.json.data?.employeeId, 'EMP002')
  expect('…as Pending, whatever was sent', filed.json.data?.status, 'Pending')
  const leaveId = filed.json.data._id
  expect('employee cannot approve own', (await call(employee.cookie, 'POST', `/leaves/${leaveId}/approve`)).status, 403)
  expect('old PUT-status path ignored', (await call(admin.cookie, 'PUT', `/leaves/${leaveId}`, { status: 'Approved' })).json.data?.status, 'Pending')
  const managerOwn = await call(manager.cookie, 'POST', '/leaves', { type: 'Casual', from: dayKey, to: dayKey, reason: 'probe' })
  expect('manager files own leave', managerOwn.json.data?.employeeId, undefined) // managers file for anyone → employeeId required
  expect('manager approves Priya', (await call(manager.cookie, 'POST', `/leaves/${leaveId}/approve`)).json.data?.status, 'Approved')
  expect('approve twice', (await call(manager.cookie, 'POST', `/leaves/${leaveId}/approve`)).status, 409)
  expect('employee cannot cancel approved', (await call(employee.cookie, 'POST', `/leaves/${leaveId}/cancel`)).status, 409)
  expect('manager cancels', (await call(manager.cookie, 'POST', `/leaves/${leaveId}/cancel`)).json.data?.status, 'Cancelled')

  // Manager deciding on own leave.
  const arjunLeave = await call(manager.cookie, 'POST', '/leaves', { employeeId: 'EMP001', type: 'Casual', from: dayKey, to: dayKey, reason: 'probe' })
  expect('manager files own leave with id', arjunLeave.status, 201)
  expect('manager cannot approve own', (await call(manager.cookie, 'POST', `/leaves/${arjunLeave.json.data._id}/approve`)).status, 409)
  expect('admin approves it', (await call(admin.cookie, 'POST', `/leaves/${arjunLeave.json.data._id}/approve`)).status, 200)
  await call(admin.cookie, 'POST', `/leaves/${arjunLeave.json.data._id}/cancel`)

  // Allowlists.
  const emp = (await call(admin.cookie, 'GET', '/employees')).json.data.find((e) => e.employeeId === 'EMP003')
  const upd = await call(admin.cookie, 'PUT', `/employees/${emp._id}`, { status: 'Inactive', employeeId: 'HACK', $set: { role: 'x' }, phone: '+91 90000 00000' })
  expect('employee update ignores status', upd.json.data?.status, emp.status)
  expect('employee update ignores employeeId', upd.json.data?.employeeId, 'EMP003')
  expect('employee update keeps allowed field', upd.json.data?.phone, '+91 90000 00000')

  // Delete with history → 409 HAS_HISTORY; archive; restore.
  const del = await call(admin.cookie, 'DELETE', `/employees/${emp._id}`)
  expect('delete with history', del.status, 409)
  expect('…code', del.json.code, 'HAS_HISTORY')
  console.log('     ', del.json.message)
  const holder = (await call(admin.cookie, 'GET', '/assets')).json.data.find((a) => a.employeeId)
  const holderEmp = (await call(admin.cookie, 'GET', '/employees')).json.data.find((e) => e.employeeId === holder.employeeId)
  expect('archive someone holding assets', (await call(admin.cookie, 'POST', `/employees/${holderEmp._id}/archive`)).status, 409)
  expect('manager cannot archive', (await call(manager.cookie, 'POST', `/employees/${emp._id}/archive`)).status, 403)
  const archived = await call(admin.cookie, 'POST', `/employees/${emp._id}/archive`)
  expect('archive', archived.json.data?.status, 'Inactive')
  const restored = await call(admin.cookie, 'POST', `/employees/${emp._id}/restore`)
  expect('restore', ['Active', 'On Leave'].includes(restored.json.data?.status), true)

  // A brand-new employee with no history can be deleted.
  const fresh = await call(admin.cookie, 'POST', '/employees', { name: 'Probe Person', role: 'Tester', department: 'Engineering', email: 'probe.person@acme-demo.in', joiningDate: dayKey, status: 'Onboarding' })
  expect('create employee', fresh.status, 201)
  expect('…status default, not client', fresh.json.data?.status, 'Active')
  expect('delete without history', (await call(admin.cookie, 'DELETE', `/employees/${fresh.json.data._id}`)).status, 200)

  // Users: last admin protection, deactivation ends sessions.
  const users = (await call(admin.cookie, 'GET', '/users')).json.data
  const me = users.find((u) => u.role === 'admin')
  expect('admin cannot demote self', (await call(admin.cookie, 'PUT', `/users/${me.id}`, { role: 'manager' })).status, 409)
  const priyaUser = users.find((u) => u.role === 'employee')
  expect('switch Priya off', (await call(admin.cookie, 'PUT', `/users/${priyaUser.id}`, { active: false })).json.data?.active, false)
  expect('Priya’s old session stops working', (await call(employee.cookie, 'GET', '/leaves')).status, 401)
  expect('Priya can’t sign in', (await call(null, 'POST', '/auth/login', { email: 'priya.sharma@acme-demo.in', password: PASSWORD })).status, 403)
  await call(admin.cookie, 'PUT', `/users/${priyaUser.id}`, { active: true })
  const back = await login('priya.sharma@acme-demo.in')

  // Change own password: other session ends, this one continues.
  const second = await login('priya.sharma@acme-demo.in')
  const changed = await call(back.cookie, 'PUT', '/auth/password', { currentPassword: PASSWORD, newPassword: 'a-new-password-1' })
  expect('change password', changed.status, 200)
  expect('…other session ended', (await call(second.cookie, 'GET', '/auth/me')).status, 401)
  expect('…this session continues with new cookie', (await call(changed.cookie, 'GET', '/auth/me')).status, 200)
  await call(changed.cookie, 'PUT', '/auth/password', { currentPassword: 'a-new-password-1', newPassword: PASSWORD })

  // Activity names the person.
  const latest = (await call(admin.cookie, 'GET', '/activity?limit=5&module=leave')).json.data[0]
  expect('activity actor is a person', latest.actor, ['Arjun Mehta', 'Neha Kapoor'])

  // Brute force limiter.
  let last
  for (let i = 0; i < 11; i++) last = await call(null, 'POST', '/auth/login', { email: 'meera.pillai@acme-demo.in', password: 'wrong-guess' })
  expect('limiter after 10 failures', last.status, 429)

  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)

})
