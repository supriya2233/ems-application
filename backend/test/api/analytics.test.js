import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { ADMIN, MANAGER, startApi } from './harness.js'
import { attendanceByMonth, attendanceSummary, monthRange, payrollByMonth } from '../../src/services/analyticsRules.js'
import { startOfToday } from '../../src/services/leaveRules.js'

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('analytics: totals counted by the database match counting every record', async () => {
  const db = api.db()
  const admin = await api.login(ADMIN)
  const res = await admin('/analytics?months=12')
  assert.equal(res.status, 200, res.body.message)
  const data = res.body.data

  const range = monthRange(startOfToday(), 12)
  const from = new Date(`${range[0].startKey}T00:00:00Z`)
  const to = new Date(`${range.at(-1).endKey}T00:00:00Z`)
  const attendance = await db.collection('attendances').find({ date: { $gte: from, $lte: to } }).toArray()
  const payslips = await db.collection('payrolls').find({ month: { $in: range.map((m) => m.long) } }).toArray()
  assert.ok(attendance.length > 0 && payslips.length > 0, 'the demo has attendance and payslips')

  const statuses = ['Present', 'WFH', 'Late', 'Absent', 'On Leave']
  const expected = attendanceSummary(attendance, statuses)
  assert.equal(data.attendance.marked, expected.marked)
  assert.equal(data.attendance.rate, expected.rate)
  assert.deepEqual(data.attendance.byStatus, expected.byStatus)
  assert.deepEqual(data.attendance.months, attendanceByMonth(attendance, range))
  assert.deepEqual(data.payroll, payrollByMonth(payslips, range))

  // Headcount still adds up after fetching fewer fields.
  const people = await db.collection('employees').countDocuments({ status: { $ne: 'Inactive' } })
  assert.equal(data.summary.headcount, people)
  assert.equal(data.departments.reduce((sum, d) => sum + d.count, 0), people)

  // Managers get the same charts without salary totals.
  const manager = await api.login(MANAGER)
  const managerView = (await manager('/analytics?months=12')).body.data
  assert.equal(managerView.payroll, null)
  assert.equal(managerView.summary.lastPayroll, null)
})
