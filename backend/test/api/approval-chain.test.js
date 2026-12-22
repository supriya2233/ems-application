import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'

import { ADMIN, MANAGER, settle, startApi } from './harness.js'

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

/* A working Tuesday in May next year, plus `weeks` weeks: far from the demo's own leave. */
const Y = new Date().getUTCFullYear() + 1
function tuesday(weeks) {
  const date = new Date(Date.UTC(Y, 4, 1))
  while (date.getUTCDay() !== 2) date.setUTCDate(date.getUTCDate() + 1)
  date.setUTCDate(date.getUTCDate() + weeks * 7)
  return date.toISOString().slice(0, 10)
}

test('leave approval: any manager, own managers only, or manager then admin', async () => {
  const db = api.db()
  const admin = await api.login(ADMIN)
  const manager = await api.login(MANAGER) // Arjun Mehta, Engineering
  const managerName = (await db.collection('employees').findOne({ email: MANAGER })).name

  const engineer = await db.collection('employees').findOne({ department: 'Engineering', manager: managerName, name: { $ne: managerName }, status: 'Active' })
  const salesPerson = await db.collection('employees').findOne({ department: 'Sales', manager: { $ne: managerName }, status: 'Active' })
  assert.ok(engineer && salesPerson, 'demo people found')

  let week = 0
  const request = async (person) => {
    const day = tuesday(week++)
    const res = await admin('/leaves', { method: 'POST', body: { employeeId: person.employeeId, type: 'Casual', from: day, to: day, reason: 'Family visit' } })
    assert.equal(res.status, 201, res.body.message)
    return res.body.data
  }
  const setMode = async (leaveApprovalMode) => {
    const res = await admin('/settings', { method: 'PUT', body: { leaveApprovalMode } })
    assert.equal(res.status, 200, res.body.message)
  }
  const inbox = async (session) => (await session('/approvals')).body.data.filter((item) => item.kind === 'leave')
  const approve = (session, leave) => session(`/leaves/${leave._id}/approve`, { method: 'POST', body: {} })

  // Default: any manager decides, in one step.
  assert.equal((await admin('/settings')).body.data.leaveApprovalMode, 'any')
  const anyLeave = await request(salesPerson)
  const anyOk = await approve(manager, anyLeave)
  assert.equal(anyOk.status, 200)
  assert.equal(anyOk.body.data.status, 'Approved')

  // Unknown mode refused.
  assert.equal((await admin('/settings', { method: 'PUT', body: { leaveApprovalMode: 'boss' } })).status, 400)

  // "manager": only for people in your reporting line.
  await setMode('manager')
  const outside = await request(salesPerson)
  const refused = await approve(manager, outside)
  assert.equal(refused.status, 403)
  assert.match(refused.body.message, /doesn’t report to you/)
  assert.ok(!(await inbox(manager)).some((item) => item.leave._id === String(outside._id)), 'not in the manager’s inbox')
  assert.ok((await inbox(admin)).some((item) => item.leave._id === String(outside._id)), 'in the admin’s inbox')
  const inside = await request(engineer)
  const insideOk = await approve(manager, inside)
  assert.equal(insideOk.status, 200)
  assert.equal(insideOk.body.data.status, 'Approved')
  assert.equal((await admin(`/leaves/${outside._id}/approve`, { method: 'POST', body: {} })).body.data.status, 'Approved')

  // "two-step": the manager first, then an admin.
  await setMode('two-step')
  const chained = await request(engineer)
  const step1Item = (await inbox(manager)).find((item) => item.leave._id === String(chained._id))
  assert.equal(step1Item?.approval.stage, 'manager')
  assert.equal(step1Item.approval.final, false)

  const step1 = await approve(manager, chained)
  assert.equal(step1.status, 200, step1.body.message)
  assert.match(step1.body.message, /needs an admin’s final approval/)
  assert.equal(step1.body.data.status, 'Pending')
  assert.equal(step1.body.data.managerApproval.by, managerName)

  const twice = await approve(manager, chained)
  assert.equal(twice.status, 403)
  assert.match(twice.body.message, /final approval is an admin’s/)
  assert.ok(!(await inbox(manager)).some((item) => item.leave._id === String(chained._id)), 'gone from the manager’s inbox')

  const step2Item = (await inbox(admin)).find((item) => item.leave._id === String(chained._id))
  assert.equal(step2Item?.approval.managerApproval.by, managerName)
  const step2 = await approve(admin, chained)
  assert.equal(step2.body.data.status, 'Approved')

  // A manager's reject ends it at the first step.
  const rejected = await request(engineer)
  const no = await manager(`/leaves/${rejected._id}/reject`, { method: 'POST', body: { note: 'Release week' } })
  assert.equal(no.body.data.status, 'Rejected')

  // Changing the dates after the manager's yes starts the approval over.
  const moved = await request(engineer)
  await approve(manager, moved)
  const newDay = tuesday(week++)
  const edit = await admin(`/leaves/${moved._id}`, { method: 'PUT', body: { from: newDay, to: newDay } })
  assert.equal(edit.status, 200, edit.body.message)
  assert.equal((await db.collection('leaves').findOne({ _id: new mongoose.Types.ObjectId(moved._id) })).managerApproval, null)

  // The activity log tells the story.
  await settle()
  const logged = await db.collection('activitylogs').findOne({ type: 'leave.manager-approved' })
  assert.match(logged?.summary || '', new RegExp(`${managerName} approved .+; waiting for an admin`))

  await setMode('any')
})
