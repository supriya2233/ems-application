import test from 'node:test'
import assert from 'node:assert/strict'

import { OWN_TASK_FIELDS, WRITABLE, pickFields } from '../src/services/fields.js'

test('only listed fields are kept', () => {
  const body = pickFields(
    { name: 'Priya', role: 'Engineer', status: 'Active', employeeId: 'EMP999', _id: 'x', candidateId: 'C1', leaveFrom: '2026-01-01' },
    WRITABLE.employees,
  )
  assert.deepEqual(body, { name: 'Priya', role: 'Engineer' })
})

test('workflow statuses are not writable where a workflow owns them', () => {
  assert.equal(WRITABLE.employees.includes('status'), false) // onboarding / leave / offboarding
  assert.equal(WRITABLE.leave.includes('status'), false) // approve / reject / cancel
  assert.equal(WRITABLE.leave.includes('days'), false) // counted by the server
  assert.equal(WRITABLE.payroll.includes('net'), false) // calculated
  assert.equal(WRITABLE.assets.includes('history'), false) // kept by the server
})

test('MongoDB operators are dropped, at the top level or nested', () => {
  assert.deepEqual(pickFields({ $set: { role: 'admin' }, title: 'ok' }, WRITABLE.tasks), { title: 'ok' })
  assert.deepEqual(pickFields({ title: { $gt: '' } }, WRITABLE.tasks), {})
  assert.deepEqual(pickFields({ title: [{ x: { $ne: 1 } }] }, WRITABLE.tasks), {})
})

test('undefined is skipped but empty values and false are kept', () => {
  assert.deepEqual(pickFields({ title: undefined, description: '', status: 'To Do' }, WRITABLE.tasks), {
    description: '',
    status: 'To Do',
  })
  assert.deepEqual(pickFields({ active: false }, WRITABLE.departments), { active: false })
})

test('inherited and odd inputs give an empty object', () => {
  assert.deepEqual(pickFields(Object.create({ title: 'inherited' }), WRITABLE.tasks), {})
  assert.deepEqual(pickFields(null, WRITABLE.tasks), {})
  assert.deepEqual(pickFields('title', WRITABLE.tasks), {})
  assert.deepEqual(pickFields(['title'], WRITABLE.tasks), {})
})

test('an employee may only move their task to another status', () => {
  assert.deepEqual(pickFields({ status: 'Completed', assigneeId: 'EMP001', dueDate: '2030-01-01' }, OWN_TASK_FIELDS), {
    status: 'Completed',
  })
})
