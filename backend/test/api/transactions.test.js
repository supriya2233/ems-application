import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { ADMIN, settle, startApi } from './harness.js'

/*
 * The test database is a replica set, so inTransaction() really uses
 * transactions here (services/transactions.js).
 */

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('inTransaction: everything or nothing, and events only after the commit', async () => {
  const { inTransaction, transactionsSupported } = await import('../../src/services/transactions.js')
  const { bus, publish } = await import('../../src/services/events.js')
  const { default: Department } = await import('../../src/models/Department.js')

  assert.equal(await transactionsSupported(), true, 'the test database supports transactions')

  const seen = []
  const listen = (event) => seen.push(event.type)
  bus.on('domain-event', listen)
  try {
    await assert.rejects(
      inTransaction(async () => {
        await Department.create({ departmentId: 'DEP900', name: 'Rolled Back', code: 'RBK', manager: 'Nobody' })
        publish({ type: 'test.rolled-back', module: 'departments', action: 'created', summary: 'x' })
        assert.deepEqual(seen, [], 'held back while the transaction is open')
        throw new Error('boom')
      }),
      /boom/,
    )
    assert.equal(await Department.exists({ name: 'Rolled Back' }), null, 'the write was undone')
    assert.deepEqual(seen, [], 'a failed action announces nothing')

    const result = await inTransaction(async () => {
      await Department.create({ departmentId: 'DEP901', name: 'Committed', code: 'CMT', manager: 'Somebody' })
      publish({ type: 'test.committed', module: 'departments', action: 'created', summary: 'y' })
      return 'done'
    })
    assert.equal(result, 'done')
    assert.ok(await Department.exists({ name: 'Committed' }))
    assert.deepEqual(seen, ['test.committed'], 'sent once, after the commit')
  } finally {
    bus.off('domain-event', listen)
  }
})

test('a hire that fails halfway leaves nothing behind', async () => {
  const admin = await api.login(ADMIN)
  const db = api.db()
  const riya = await db.collection('recruitments').findOne({ candidateName: 'Riya Bose' })
  assert.equal(riya.status, 'Selected')

  // Make step 2 (the onboarding checklist) fail: its next ID is already taken.
  const counters = Object.fromEntries((await db.collection('counters').find().toArray()).map((c) => [c._id, c.seq]))
  const nextOnboarding = `ONB${String(counters.onboarding + 1).padStart(3, '0')}`
  await db.collection('onboardings').insertOne({ onboardingId: nextOnboarding, employeeId: 'EMP999', employeeName: 'Placeholder', department: 'Design' })
  const employeesBefore = await db.collection('employees').countDocuments()
  const activityBefore = await db.collection('activitylogs').countDocuments()

  const hire = await admin(`/recruitment/${riya._id}/hire`, {
    method: 'POST',
    body: { role: 'Product Designer', department: 'Design', joiningDate: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), email: 'riya.bose@acme-demo.in', salary: { basic: 70000 } },
  })
  assert.ok(hire.status >= 400, `the hire failed (${hire.status}: ${hire.body.message})`)
  await settle()

  assert.equal(await db.collection('employees').countDocuments(), employeesBefore, 'no employee created')
  assert.equal(await db.collection('salaries').countDocuments({ employeeId: { $nin: (await db.collection('employees').distinct('employeeId')) } }), 0, 'no orphan salary')
  assert.equal((await db.collection('recruitments').findOne({ _id: riya._id })).status, 'Selected', 'the candidate is still Selected')
  const countersAfter = Object.fromEntries((await db.collection('counters').find().toArray()).map((c) => [c._id, c.seq]))
  assert.equal(countersAfter.employees, counters.employees, 'no employee number used up')
  assert.equal(await db.collection('activitylogs').countDocuments(), activityBefore, 'nothing in the activity log')

  // Clear the obstacle: the same hire now works, with the next number.
  await db.collection('onboardings').deleteOne({ onboardingId: nextOnboarding, employeeId: 'EMP999' })
  const again = await admin(`/recruitment/${riya._id}/hire`, {
    method: 'POST',
    body: { role: 'Product Designer', department: 'Design', joiningDate: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), email: 'riya.bose@acme-demo.in', salary: { basic: 70000 } },
  })
  assert.equal(again.status, 201, again.body.message)
  assert.equal(again.body.data.employee.employeeId, `EMP${String(counters.employees + 1).padStart(3, '0')}`)
})
