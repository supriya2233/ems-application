import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  approvalOutcome,
  calculateBalances,
  daysOver,
  overBalanceNote,
  policyOf,
  requestProblem,
} from '../src/services/leaveRules.js'
import { absentDays, unpaidLeaveDays } from '../src/services/payrollRules.js'

const casual = { type: 'Casual', allowance: 12, used: 10, pending: 1, remaining: 2 }
const dates = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05']

test('days over the balance: pending counts when requesting, not when approving', () => {
  assert.equal(daysOver(casual, 2), 0)
  assert.equal(daysOver(casual, 2, { countPending: true }), 1)
  assert.equal(daysOver(casual, 4), 2)
  assert.equal(daysOver({ ...casual, remaining: -3 }, 2), 2, 'never more than the request itself')
  assert.equal(daysOver({ type: 'Unpaid', remaining: null }, 30), 0, 'no limit, never over')
  assert.equal(daysOver(null, 5), 0)
})

test('the policy defaults to "admins approve" for old or missing settings', () => {
  assert.equal(policyOf({}), 'admin')
  assert.equal(policyOf({ overBalancePolicy: 'nonsense' }), 'admin')
  assert.equal(policyOf({ overBalancePolicy: 'unpaid' }), 'unpaid')
})

test('only "block" stops a request from being sent', () => {
  assert.match(requestProblem('block', 2, 'Casual'), /2 days over your Casual leave balance/)
  assert.equal(requestProblem('block', 0, 'Casual'), '')
  assert.equal(requestProblem('admin', 2, 'Casual'), '')
  assert.equal(requestProblem('unpaid', 2, 'Casual'), '')
})

test('approving over the balance follows the policy', () => {
  assert.deepEqual(approvalOutcome('admin', 0, { dates }), { problem: '', unpaidDates: [] })
  assert.match(approvalOutcome('admin', 2, { isAdmin: false, dates, type: 'Casual' }).problem, /Only an admin/)
  assert.equal(approvalOutcome('admin', 2, { isAdmin: true, dates }).problem, '')
  assert.match(approvalOutcome('block', 1, { isAdmin: true, dates }).problem, /doesn’t allow/)

  const unpaid = approvalOutcome('unpaid', 2, { dates })
  assert.equal(unpaid.problem, '')
  assert.deepEqual(unpaid.unpaidDates, ['2026-03-04', '2026-03-05'], 'the last days become unpaid')
})

test('the note says what will happen', () => {
  assert.match(overBalanceNote('admin', 1, casual), /1 day over the Casual leave balance \(2 left, 1 already requested\)\. Only an admin/)
  assert.match(overBalanceNote('unpaid', 2, casual), /the last 2 days are unpaid/)
  assert.match(overBalanceNote('block', 2, casual), /isn’t allowed/)
  assert.equal(overBalanceNote('admin', 0, casual), '')
})

test('unpaid days beyond the balance don’t use it up, and payroll deducts them', () => {
  const leaves = [
    { type: 'Casual', status: 'Approved', from: '2026-03-02', to: '2026-03-05', days: 4, unpaidDates: ['2026-03-04', '2026-03-05'] },
    { type: 'Casual', status: 'Approved', from: '2026-01-05', to: '2026-01-14', days: 10 },
  ]
  const balance = calculateBalances(leaves, { Casual: 12 }, 2026).find((item) => item.type === 'Casual')
  assert.equal(balance.used, 12)
  assert.equal(balance.unpaid, 2)
  assert.equal(balance.remaining, 0)

  const employed = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06']
  assert.equal(unpaidLeaveDays(leaves, employed), 2)

  const attendance = [{ date: '2026-03-05', status: 'Absent' }, { date: '2026-03-06', status: 'Absent' }]
  assert.equal(absentDays(attendance, employed, leaves), 1, 'an unpaid day is not also an absence')
})
