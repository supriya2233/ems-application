import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { ADMIN, EMPLOYEE, MANAGER, settle, startApi } from './harness.js'

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('self-service: people keep their own contact details, and only their own', async () => {
  const db = api.db()
  const me = await db.collection('employees').findOne({ email: EMPLOYEE })
  const someoneElse = await db.collection('employees').findOne({ email: { $nin: [EMPLOYEE, MANAGER, ADMIN] }, status: 'Active' })
  const manager = await db.collection('employees').findOne({ email: MANAGER })

  const employee = await api.login(EMPLOYEE)
  const contact = {
    phone: '+91 98450 12345',
    address: '14 Residency Road\nBengaluru 560025',
    emergencyContact: { name: 'Meera Sharma', relationship: 'Sister', phone: '+91 99000 11111' },
  }

  // Their own: saved, trimmed, and only contact fields are taken.
  const saved = await employee(`/employees/${me.employeeId}/contact`, {
    method: 'PUT',
    body: { ...contact, role: 'CEO', status: 'Inactive', department: 'Finance' },
  })
  assert.equal(saved.status, 200, saved.body.message)
  assert.equal(saved.body.message, 'Your contact details are saved')
  const stored = await db.collection('employees').findOne({ employeeId: me.employeeId })
  assert.equal(stored.phone, contact.phone)
  assert.equal(stored.address, contact.address)
  assert.deepEqual({ ...stored.emergencyContact }, contact.emergencyContact)
  assert.equal(stored.role, me.role, 'role untouched')
  assert.equal(stored.status, me.status, 'status untouched')
  assert.equal(stored.department, me.department, 'department untouched')

  // The overview they read shows it, plus their attendance and documents.
  const overview = await employee(`/employees/${me.employeeId}/overview`)
  assert.equal(overview.status, 200)
  assert.equal(overview.body.data.employee.address, contact.address)
  assert.ok(Array.isArray(overview.body.data.attendance.recent))
  assert.ok(Array.isArray(overview.body.data.documents))

  // Checked: a bad phone, half an emergency contact, nothing to change.
  const badPhone = await employee(`/employees/${me.employeeId}/contact`, { method: 'PUT', body: { phone: 'call me' } })
  assert.equal(badPhone.status, 400)
  const half = await employee(`/employees/${me.employeeId}/contact`, { method: 'PUT', body: { emergencyContact: { name: 'Meera' } } })
  assert.equal(half.status, 400)
  assert.match(half.body.message, /both a name and a phone/)
  const nothing = await employee(`/employees/${me.employeeId}/contact`, { method: 'PUT', body: { role: 'CEO' } })
  assert.equal(nothing.status, 400)

  // Someone else's: not found (no hint that the ID exists), for an employee and a manager.
  const other = await employee(`/employees/${someoneElse.employeeId}/contact`, { method: 'PUT', body: { phone: '+91 90000 00000' } })
  assert.equal(other.status, 404)
  const managerSession = await api.login(MANAGER)
  const byManager = await managerSession(`/employees/${someoneElse.employeeId}/contact`, { method: 'PUT', body: { phone: '+91 90000 00000' } })
  assert.equal(byManager.status, 404)
  const ownByManager = await managerSession(`/employees/${manager.employeeId}/contact`, { method: 'PUT', body: { phone: '+91 90000 00001' } })
  assert.equal(ownByManager.status, 200, 'a manager keeps their own details too')
  assert.equal((await db.collection('employees').findOne({ employeeId: someoneElse.employeeId })).phone, someoneElse.phone)

  // HR may correct anyone's.
  const admin = await api.login(ADMIN)
  const byAdmin = await admin(`/employees/${someoneElse.employeeId}/contact`, { method: 'PUT', body: { address: 'Pune' } })
  assert.equal(byAdmin.status, 200)
  assert.equal(byAdmin.body.message, 'Contact details updated')

  // The activity log says what happened, in plain words.
  await settle()
  const logged = await db.collection('activitylogs').findOne({ type: 'employees.contact-updated', employeeId: me.employeeId })
  assert.ok(logged, 'logged')
  assert.match(logged.summary, /Updated .+’s contact details/)
})
