import { test } from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_MONEY, formatMoney, moneyFormat, setMoneyFormat } from '../src/services/money.js'
import { calculatePay, companyDeductions, deductionRulesProblem } from '../src/services/payrollRules.js'

test('money is written in the company currency and number format', () => {
  setMoneyFormat({ currency: 'INR', numberLocale: 'en-IN' })
  assert.equal(formatMoney(125000), '₹1,25,000')
  setMoneyFormat({ currency: 'USD', numberLocale: 'en-US' })
  assert.equal(formatMoney(125000.4), '$125,000')
  setMoneyFormat({ currency: 'EUR', numberLocale: 'de-DE' })
  assert.match(formatMoney(125000), /^125\.000\s€$/)
  setMoneyFormat({ currency: 'XYZ', numberLocale: 'nope' })
  assert.deepEqual(moneyFormat(), DEFAULT_MONEY, 'unknown values fall back to INR / en-IN')
})

const pf = { name: 'Provident Fund', kind: 'percent', value: 12, base: 'basic', cap: 1800 }
const pt = { name: 'Professional tax', kind: 'fixed', value: 200 }

test('company deductions: percent of earned pay with a cap, fixed amounts, disabled skipped', () => {
  assert.deepEqual(companyDeductions([pf, pt], { earnedBasic: 10000, earnedGross: 15000 }), [
    { name: 'Provident Fund', amount: 1200 },
    { name: 'Professional tax', amount: 200 },
  ])
  assert.equal(companyDeductions([pf], { earnedBasic: 60000, earnedGross: 80000 })[0].amount, 1800, 'capped')
  assert.equal(companyDeductions([{ ...pf, base: 'gross', cap: null }], { earnedBasic: 10000, earnedGross: 15000 })[0].amount, 1800)
  assert.deepEqual(companyDeductions([{ ...pt, enabled: false }], { earnedBasic: 1, earnedGross: 1 }), [])
  assert.equal(companyDeductions([pt], { earnedBasic: 0, earnedGross: 0 })[0].amount, 0, 'nothing earned, nothing deducted')
})

test('payslip: company deductions follow loss of pay and never push net below zero', () => {
  const full = calculatePay({ basic: 20000, allowances: 10000, otherDeductions: 1000, workingDays: 20, rules: [pf, pt] })
  assert.deepEqual(full.breakdown.statutory, [{ name: 'Provident Fund', amount: 1800 }, { name: 'Professional tax', amount: 200 }])
  assert.equal(full.breakdown.statutoryTotal, 2000)
  assert.equal(full.net, 30000 - 1000 - 2000)
  assert.equal(full.gross - full.deductions, full.net)

  const half = calculatePay({ basic: 20000, allowances: 0, workingDays: 20, unpaidDays: 10, rules: [pf] })
  assert.equal(half.breakdown.statutory[0].amount, 1200, '12% of the 10,000 basic actually earned')

  const tiny = calculatePay({ basic: 1000, workingDays: 20, unpaidDays: 19, otherDeductions: 30, rules: [pt] })
  assert.equal(tiny.net, 0)
  assert.equal(tiny.breakdown.statutory[0].amount, 20, 'capped at what was left')

  assert.deepEqual(calculatePay({ basic: 1000, workingDays: 20 }).breakdown.statutory, [], 'no rules, no lines')
})

test('deduction rules are checked before saving', () => {
  assert.equal(deductionRulesProblem([pf, pt]), '')
  assert.equal(deductionRulesProblem([]), '')
  assert.match(deductionRulesProblem([{ ...pt, name: ' ' }]), /needs a name/)
  assert.match(deductionRulesProblem([pt, { ...pt }]), /two deductions/)
  assert.match(deductionRulesProblem([{ ...pf, value: 120 }]), /at most 100/)
  assert.match(deductionRulesProblem([{ ...pf, value: 12.345 }]), /2 decimals/)
  assert.match(deductionRulesProblem([{ ...pf, base: 'net' }]), /basic or of gross/)
  assert.match(deductionRulesProblem([{ ...pt, value: 200.5 }]), /whole number/)
  assert.match(deductionRulesProblem([{ ...pt, cap: -1 }]), /monthly maximum/)
  assert.match(deductionRulesProblem([{ ...pt, kind: 'other' }]), /percentage or a fixed/)
  assert.match(deductionRulesProblem(Array.from({ length: 11 }, (_, i) => ({ ...pt, name: `T${i}` }))), /At most 10/)
})
