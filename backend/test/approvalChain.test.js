import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  approvalModeOf,
  chainDecision,
  firstApproverIn,
  leaveStage,
  managerChain,
  waitingFor,
} from '../src/services/approvalChain.js'

const MANAGER_OF = {
  'Ananya Rao': 'Arjun Mehta',
  'Arjun Mehta': 'Neha Kapoor',
  'Neha Kapoor': 'Neha Kapoor', // her own manager: the top
  'Loop A': 'Loop B',
  'Loop B': 'Loop A',
}

test('managerChain follows the reporting line upwards and stops safely', () => {
  assert.deepEqual(managerChain('Ananya Rao', MANAGER_OF), ['Arjun Mehta', 'Neha Kapoor'])
  assert.deepEqual(managerChain('Neha Kapoor', MANAGER_OF), [])
  assert.deepEqual(managerChain('Loop A', MANAGER_OF), ['Loop B'])
  assert.deepEqual(managerChain('Nobody', MANAGER_OF), [])
})

test('firstApproverIn picks the nearest manager who can sign in', () => {
  assert.equal(firstApproverIn(['Arjun Mehta', 'Neha Kapoor'], new Set(['Neha Kapoor'])), 'Neha Kapoor')
  assert.equal(firstApproverIn(['Arjun Mehta'], new Set()), null)
})

test('approvalModeOf falls back to "any"', () => {
  assert.equal(approvalModeOf({ leaveApprovalMode: 'two-step' }), 'two-step')
  assert.equal(approvalModeOf({ leaveApprovalMode: 'boss' }), 'any')
  assert.equal(approvalModeOf(null), 'any')
})

test('leaveStage and waitingFor', () => {
  assert.equal(leaveStage({ mode: 'two-step', firstApprover: 'Arjun Mehta', managerApproved: false }), 'manager')
  assert.equal(leaveStage({ mode: 'two-step', firstApprover: 'Arjun Mehta', managerApproved: true }), 'final')
  assert.equal(leaveStage({ mode: 'two-step', firstApprover: null, managerApproved: false }), 'final')
  assert.equal(leaveStage({ mode: 'manager', firstApprover: 'Arjun Mehta' }), 'final')

  assert.equal(waitingFor({ mode: 'two-step', firstApprover: 'Arjun Mehta', managerApproved: false }), 'Arjun Mehta')
  assert.equal(waitingFor({ mode: 'two-step', firstApprover: 'Arjun Mehta', managerApproved: true }), 'an admin')
  assert.equal(waitingFor({ mode: 'manager', firstApprover: 'Arjun Mehta' }), 'Arjun Mehta or an admin')
  assert.equal(waitingFor({ mode: 'manager', firstApprover: null }), 'an admin')
  assert.equal(waitingFor({ mode: 'any' }), 'a manager or admin')
})

const request = { employeeName: 'Ananya Rao', chain: ['Arjun Mehta', 'Neha Kapoor'], firstApprover: 'Arjun Mehta', managerApproved: false }

test('chainDecision: admins always decide, and finally', () => {
  for (const mode of ['any', 'manager', 'two-step']) {
    assert.deepEqual(chainDecision({ ...request, mode, action: 'approve', role: 'admin', approverName: 'Neha Kapoor' }), { problem: '', final: true })
  }
})

test('chainDecision: "any" lets every manager decide', () => {
  assert.deepEqual(chainDecision({ ...request, mode: 'any', action: 'approve', role: 'manager', approverName: 'Rohan Das' }), { problem: '', final: true })
})

test('chainDecision: "manager" only for people below you', () => {
  assert.deepEqual(chainDecision({ ...request, mode: 'manager', action: 'approve', role: 'manager', approverName: 'Arjun Mehta' }), { problem: '', final: true })
  const other = chainDecision({ ...request, mode: 'manager', action: 'reject', role: 'manager', approverName: 'Rohan Das' })
  assert.match(other.problem, /doesn’t report to you, so Arjun Mehta or an admin decides/)
  assert.equal(other.final, false)
})

test('chainDecision: "two-step" — the manager first, then an admin', () => {
  const first = chainDecision({ ...request, mode: 'two-step', action: 'approve', role: 'manager', approverName: 'Arjun Mehta' })
  assert.deepEqual(first, { problem: '', final: false }, 'goes on to an admin')

  const reject = chainDecision({ ...request, mode: 'two-step', action: 'reject', role: 'manager', approverName: 'Arjun Mehta' })
  assert.deepEqual(reject, { problem: '', final: true }, 'a reject ends it')

  const again = chainDecision({ ...request, managerApproved: true, mode: 'two-step', action: 'approve', role: 'manager', approverName: 'Arjun Mehta' })
  assert.match(again.problem, /final approval is an admin’s/)

  const noManager = chainDecision({ ...request, firstApprover: null, mode: 'two-step', action: 'approve', role: 'manager', approverName: 'Arjun Mehta' })
  assert.match(noManager.problem, /straight to an admin/)

  const outsider = chainDecision({ ...request, mode: 'two-step', action: 'approve', role: 'manager', approverName: 'Rohan Das' })
  assert.match(outsider.problem, /doesn’t report to you/)

  // A higher manager in the line may also give the first approval.
  assert.deepEqual(chainDecision({ ...request, mode: 'two-step', action: 'approve', role: 'manager', approverName: 'Neha Kapoor' }), { problem: '', final: false })
})

test('chainDecision: employees never decide here', () => {
  assert.match(chainDecision({ ...request, mode: 'any', action: 'approve', role: 'employee' }).problem, /manager or admin/)
})
