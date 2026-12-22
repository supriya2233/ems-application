import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { ADMIN, EMPLOYEE, startApi } from './harness.js'

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

const key = (date) => new Date(date).toISOString().slice(0, 10)

test('lists that grow every day can be asked for by date', async () => {
  const db = api.db()
  const admin = await api.login(ADMIN)

  // Attendance for one day: only that day, and every record of it.
  const sample = await db.collection('attendances').findOne({}, { sort: { date: -1 } })
  const day = key(sample.date)
  const oneDay = await admin(`/attendance?date=${day}`)
  assert.equal(oneDay.status, 200)
  assert.ok(oneDay.body.data.length > 0)
  assert.ok(oneDay.body.data.every((record) => key(record.date) === day))
  assert.equal(oneDay.body.data.length, await db.collection('attendances').countDocuments({ date: new Date(`${day}T00:00:00Z`) }))

  // Bad dates are refused, not silently ignored.
  assert.equal((await admin('/attendance?date=yesterday')).status, 400)
  assert.equal((await admin('/leaves?from=2026-10-31&to=2026-10-01')).status, 400)
  assert.equal((await admin('/leaves?from=2026-10-01')).status, 400)

  // Leave overlapping a range: one that starts before it and ends inside still counts.
  const leave = await db.collection('leaves').findOne({}, { sort: { from: -1 } })
  const inside = key(leave.to)
  const listed = await admin(`/leaves?from=${inside}&to=${inside}`)
  assert.equal(listed.status, 200)
  assert.ok(listed.body.data.some((item) => item._id === String(leave._id)))
  assert.ok(listed.body.data.every((item) => key(item.from) <= inside && key(item.to) >= inside))

  // An employee still sees only their own, with or without dates.
  const me = await db.collection('employees').findOne({ email: EMPLOYEE })
  const employee = await api.login(EMPLOYEE)
  const year = new Date().getUTCFullYear()
  const mine = await employee(`/leaves?from=${year - 1}-01-01&to=${year}-12-31`)
  assert.equal(mine.status, 200)
  assert.ok(mine.body.data.every((item) => item.employeeId === me.employeeId))
  assert.equal((await employee(`/attendance?date=${day}`)).status, 403, 'attendance list is for managers and admins')
})
