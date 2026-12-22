import test from 'node:test'
import assert from 'node:assert/strict'

import {
  addMonths,
  changeBetween,
  describeHistory,
  historyFromPayslips,
  monthKey,
  monthlyNet,
  salaryInForce,
  salaryProblem,
} from '../src/services/salaryRules.js'

const entry = (id, effectiveMonth, basic, extra = {}) => ({
  _id: id,
  effectiveMonth,
  basic,
  allowances: 10000,
  deductions: 5000,
  reason: 'Increment',
  createdAt: `2026-01-01T00:00:0${id}Z`,
  ...extra,
})

test('months: labels, ISO months, dates and Date objects become YYYY-MM', () => {
  assert.equal(monthKey('November 2026'), '2026-11')
  assert.equal(monthKey('2026-03'), '2026-03')
  assert.equal(monthKey('2026-03-31'), '2026-03')
  assert.equal(monthKey(new Date('2026-12-01T00:00:00Z')), '2026-12')
  assert.equal(monthKey('soon'), '')
  assert.equal(addMonths('2026-11', 2), '2027-01')
  assert.equal(addMonths('2026-01', -1), '2025-12')
})

test('salary in force: latest entry starting in or before the month', () => {
  const history = [entry(1, '2025-04', 60000, { reason: 'Joining' }), entry(2, '2026-01', 70000), entry(3, '2027-01', 80000)]
  assert.equal(salaryInForce(history, 'March 2025'), null) // before joining
  assert.equal(salaryInForce(history, '2025-04').basic, 60000)
  assert.equal(salaryInForce(history, 'December 2025').basic, 60000)
  assert.equal(salaryInForce(history, '2026-06').basic, 70000)
  assert.equal(salaryInForce(history, '2027-02').basic, 80000) // an upcoming raise, once it starts
})

test('a Correction saved later replaces the entry for the same month', () => {
  const history = [entry(1, '2026-01', 70000), entry(2, '2026-01', 72000, { reason: 'Correction' })]
  assert.equal(salaryInForce(history, '2026-05').basic, 72000)
})

test('history: change from the previous salary, current, upcoming, corrected, deletable', () => {
  const history = [
    entry(1, '2025-04', 60000, { reason: 'Joining' }),
    entry(2, '2026-01', 70000),
    entry(3, '2026-01', 72000, { reason: 'Correction' }),
    entry(4, '2027-01', 80000),
  ]
  const shown = describeHistory(history, { today: '2026-12-22', payslipMonths: ['2026-10', '2026-11'] })

  assert.deepEqual(shown.map((item) => item.basic), [80000, 72000, 70000, 60000]) // newest first
  const [upcoming, correction, corrected, joining] = shown

  assert.equal(upcoming.upcoming, true)
  assert.equal(upcoming.current, false)
  assert.equal(upcoming.deletable, true) // no payslip from 2027-01 yet
  assert.deepEqual(upcoming.change, { basicBefore: 72000, basicDiff: 8000, netBefore: 77000, netDiff: 8000, percent: 10.4 })

  assert.equal(correction.current, true)
  assert.equal(correction.change.basicDiff, 2000) // compared with the entry it corrects
  assert.equal(correction.deletable, false) // payslips exist from that month on

  assert.equal(corrected.corrected, true)
  assert.equal(corrected.current, false)
  assert.equal(joining.change, null)
})

test('monthly net and change percent', () => {
  assert.equal(monthlyNet({ basic: 50000, allowances: 8000, deductions: 3000 }), 55000)
  assert.equal(monthlyNet(null), 0)
  assert.equal(changeBetween(null, entry(1, '2026-01', 1)), null)
})

// ---------- validation ----------

const valid = { basic: 82000, allowances: 12000, deductions: 6600, effectiveMonth: '2027-01', reason: 'Increment', note: '' }
const ctx = (extra = {}) => ({ joiningMonth: '2024-05', today: '2026-12-22', lastProcessedMonth: '2026-11', existing: [entry(1, '2024-05', 70000, { reason: 'Joining' })], ...extra })

test('a valid increment passes', () => {
  assert.equal(salaryProblem(valid, ctx()), '')
})

test('amounts: whole numbers, limits, deductions not above gross', () => {
  assert.match(salaryProblem({ ...valid, basic: 0 }, ctx()), /more than 0/)
  assert.match(salaryProblem({ ...valid, basic: 82000.5 }, ctx()), /whole number/)
  assert.match(salaryProblem({ ...valid, basic: '82000' }, ctx()), /whole number/) // strings are converted before, not here
  assert.match(salaryProblem({ ...valid, basic: 10_000_001 }, ctx()), /10,000,000/)
  assert.match(salaryProblem({ ...valid, allowances: -1 }, ctx()), /Allowances/)
  assert.match(salaryProblem({ ...valid, deductions: 94001 }, ctx()), /more than basic plus allowances/)
  assert.equal(salaryProblem({ ...valid, deductions: 94000 }, ctx()), '') // exactly gross is allowed
  assert.match(salaryProblem({ ...valid, note: 'x'.repeat(301) }, ctx()), /note/)
})

test('months: not before joining, at most 12 ahead, not into a paid month', () => {
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2024-04' }, ctx({ lastProcessedMonth: '' })), /before they joined/)
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2028-01' }, ctx()), /12 months ahead.*December 2027/)
  assert.equal(salaryProblem({ ...valid, effectiveMonth: '2027-12' }, ctx()), '')
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2026-11' }, ctx()), /already been paid.*December 2026 at the earliest/)
  assert.equal(salaryProblem({ ...valid, effectiveMonth: '2026-12' }, ctx()), '') // the month after the last paid one
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2026-13' }, ctx()), /Choose the month/)
})

test('reasons: same month needs Correction; Correction needs a same-month entry; Joining only first', () => {
  const existing = [entry(1, '2024-05', 70000, { reason: 'Joining' }), entry(2, '2027-01', 80000)]
  assert.match(salaryProblem(valid, ctx({ existing })), /choose the reason “Correction”/)
  assert.equal(salaryProblem({ ...valid, reason: 'Correction' }, ctx({ existing })), '')
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2027-02', reason: 'Correction' }, ctx({ existing })), /there is none/)
  assert.match(salaryProblem({ ...valid, effectiveMonth: '2027-02', reason: 'Joining' }, ctx({ existing })), /already has a salary/)
  assert.equal(salaryProblem({ ...valid, effectiveMonth: '2024-05', reason: 'Joining' }, ctx({ existing: [], lastProcessedMonth: '' })), '')
  assert.match(salaryProblem({ ...valid, reason: 'Bonus' }, ctx()), /Choose a reason/)
})

// ---------- migration ----------

test('history from payslips: one entry per change, oldest first', () => {
  const payslips = [
    { month: 'December 2026', basic: 90000, allowances: 12000, deductions: 9000, breakdown: { workingDays: 22, otherDeductions: 7000 } },
    { month: 'October 2026', basic: 82000, allowances: 12000, deductions: 6600 }, // made by hand: all deductions are regular
    { month: 'November 2026', basic: 82000, allowances: 12000, deductions: 8200, breakdown: { workingDays: 21, otherDeductions: 6600 } },
    { month: 'not a month', basic: 1, allowances: 0, deductions: 0 },
  ]
  const history = historyFromPayslips(payslips, { joiningMonth: '2026-10' })
  assert.deepEqual(
    history.map(({ effectiveMonth, basic, allowances, deductions, reason }) => ({ effectiveMonth, basic, allowances, deductions, reason })),
    [
      { effectiveMonth: '2026-10', basic: 82000, allowances: 12000, deductions: 6600, reason: 'Joining' },
      { effectiveMonth: '2026-12', basic: 90000, allowances: 12000, deductions: 7000, reason: 'Other' },
    ],
  )
  assert.match(history[1].note, /Recovered from payslips \(December 2026\)/)
  assert.equal(historyFromPayslips(payslips, { joiningMonth: '2020-01' })[0].reason, 'Other') // started before the payslips
  assert.deepEqual(historyFromPayslips([]), [])
})

// ---------- starting pay on the Hire form ----------

import { startingSalary } from '../src/services/hiringService.js'

test('hire: empty basic means no salary yet; filled in becomes a Joining entry', () => {
  const joining = new Date('2027-01-04T00:00:00Z')
  assert.equal(startingSalary({}, joining), null)
  assert.equal(startingSalary({ salary: { basic: '', allowances: '5000' } }, joining), null)
  assert.deepEqual(startingSalary({ salary: { basic: '60000', allowances: '8000', deductions: '' } }, joining), {
    effectiveMonth: '2027-01',
    basic: 60000,
    allowances: 8000,
    deductions: 0,
    reason: 'Joining',
    note: 'Set when hired',
  })
  assert.throws(() => startingSalary({ salary: { basic: '60000.5' } }, joining), /Starting pay: Basic pay must be a whole number/)
})
