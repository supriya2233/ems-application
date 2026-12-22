/*
 * Payroll maths as pure functions (no database), so every rule
 * can be tested on its own (test/phase6.test.js).
 *
 * The idea: a monthly salary is earned per working day.
 *
 *   working days   Mon–Fri (or the Settings week) minus holidays
 *   employed days  working days the person was actually employed
 *                  (joined mid-month or left mid-month → fewer)
 *   payable days   employed days − unpaid leave − unexplained absences
 *   earned         gross × payable days ÷ working days
 *   loss of pay    gross − earned
 *   net            gross − loss of pay − other deductions (tax etc.)
 */
import { dayKey, startOfToday, workingDates } from './leaveRules.js'

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/* monthLabel(2026, 10) → "November 2026" (month is 0–11) */
export const monthLabel = (year, month) => `${MONTH_NAMES[month]} ${year}`

/* parseMonth("November 2026") or parseMonth("2026-11") → { year: 2026, month: 10 } */
export function parseMonth(value) {
  const text = String(value ?? '').trim()

  const iso = /^(\d{4})-(\d{2})$/.exec(text)
  if (iso) {
    const month = Number(iso[2]) - 1
    return month >= 0 && month < 12 ? { year: Number(iso[1]), month } : null
  }

  const named = /^([A-Za-z]+)\s+(\d{4})$/.exec(text)
  if (!named) return null

  const month = MONTH_NAMES.findIndex((name) => name.toLowerCase() === named[1].toLowerCase())
  return month === -1 ? null : { year: Number(named[2]), month }
}

/* First and last day of a month as "YYYY-MM-DD" keys. */
export function monthBounds(label) {
  const parsed = parseMonth(label)
  if (!parsed) return null

  const start = new Date(Date.UTC(parsed.year, parsed.month, 1))
  const end = new Date(Date.UTC(parsed.year, parsed.month + 1, 0))

  return { label: monthLabel(parsed.year, parsed.month), startKey: dayKey(start), endKey: dayKey(end) }
}

/* The month a date falls in: "2026-11-14" → "November 2026" */
export const monthOf = (date) => {
  const day = new Date(date)
  return monthLabel(day.getUTCFullYear(), day.getUTCMonth())
}

/*
 * Months to offer in the month picker, newest first: next month,
 * this month and the 10 before it, plus any month that already
 * has payroll records (older data stays reachable).
 */
export function payrollMonths(today = startOfToday(), existing = []) {
  const now = new Date(today)
  const labels = []

  for (let offset = 1; offset >= -10; offset -= 1) {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
    labels.push(monthLabel(first.getUTCFullYear(), first.getUTCMonth()))
  }

  const sortKey = (label) => {
    const parsed = parseMonth(label)
    return parsed ? parsed.year * 12 + parsed.month : -1
  }

  return [...new Set([...labels, ...existing.filter((label) => parseMonth(label))])]
    .sort((a, b) => sortKey(b) - sortKey(a))
}

/*
 * Working days inside the month that the person was employed:
 * from the later of (month start, joining date) to the earlier of
 * (month end, last working day).
 */
export function employedWorkingDays(bounds, settings, { joiningDate, lastWorkingDay } = {}) {
  const from = [bounds.startKey, dayKey(joiningDate)].filter(Boolean).sort().at(-1)
  const to = [bounds.endKey, dayKey(lastWorkingDay)].filter(Boolean).sort()[0]

  if (from > to) return []
  return workingDates(from, to, settings)
}

/* Approved unpaid leave days that fall on the given working days. */
export function unpaidLeaveDays(leaves, employedDays) {
  const days = new Set(employedDays)
  const counted = new Set()

  for (const key of days) {
    if (leaves.some((leave) => isUnpaidDay(leave, key))) counted.add(key)
  }

  return counted.size
}

/* An approved Unpaid leave day, or a day beyond the balance made unpaid. */
function isUnpaidDay(leave, key) {
  if (leave.status !== 'Approved' || key < dayKey(leave.from) || key > dayKey(leave.to)) return false
  return leave.type === 'Unpaid' || Boolean(leave.unpaidDates?.includes(key))
}

/*
 * "Unexplained" absences: attendance marked Absent on a working day
 * the person was employed (leave days are "On Leave", not Absent).
 * Days already counted as unpaid leave are not counted twice.
 */
export function absentDays(attendance, employedDays, leaves = []) {
  const days = new Set(employedDays)
  const onUnpaidLeave = (key) => leaves.some((leave) => isUnpaidDay(leave, key))

  const absent = new Set(
    attendance
      .filter((entry) => entry.status === 'Absent')
      .map((entry) => dayKey(entry.date))
      .filter((key) => days.has(key) && !onUnpaidLeave(key)),
  )

  return absent.size
}

/*
 * The calculation itself. Every number the payslip shows comes
 * from here, so the page can explain how the net was reached.
 */
export function calculatePay({
  basic,
  allowances = 0,
  otherDeductions = 0,
  workingDays,
  employedDays = workingDays,
  unpaidDays = 0,
  absentDays: absences = 0,
  rules = [],
}) {
  const gross = Number(basic || 0) + Number(allowances || 0)
  const payableDays = Math.max(0, employedDays - unpaidDays - absences)
  const dayRate = workingDays > 0 ? gross / workingDays : 0

  const share = workingDays > 0 ? payableDays / workingDays : 0
  const earned = Math.round(gross * share)
  const lossOfPay = gross - earned

  // Never pay below zero: deductions beyond the earned amount are capped,
  // the person's own regular deductions first, then the company rules.
  const other = Math.min(Number(otherDeductions || 0), earned)
  let left = earned - other
  const statutory = companyDeductions(rules, { earnedBasic: Math.round(Number(basic || 0) * share), earnedGross: earned })
    .map((line) => {
      const amount = Math.min(line.amount, left)
      left -= amount
      return { ...line, amount }
    })
  const statutoryTotal = statutory.reduce((total, line) => total + line.amount, 0)
  const net = earned - other - statutoryTotal

  return {
    gross,
    net,
    deductions: lossOfPay + other + statutoryTotal, // net = gross − deductions, as the Payroll model expects
    breakdown: {
      workingDays,
      employedDays,
      notEmployedDays: Math.max(0, workingDays - employedDays),
      unpaidDays,
      absentDays: absences,
      payableDays,
      dayRate: Math.round(dayRate * 100) / 100,
      lossOfPay,
      otherDeductions: other,
      statutory,
      statutoryTotal,
    },
  }
}

/*
 * Company-wide deductions (Settings → Payroll deductions), e.g.
 *   { name: 'Provident Fund', kind: 'percent', value: 12, base: 'basic', cap: 1800 }
 *   { name: 'Professional tax', kind: 'fixed', value: 200 }
 * Percentages are of what was earned this month (after loss of pay),
 * so a part month pays a part contribution. Disabled rules are skipped.
 * → [{ name, amount }] in whole units
 */
export function companyDeductions(rules = [], { earnedBasic = 0, earnedGross = 0 } = {}) {
  return rules
    .filter((rule) => rule && rule.enabled !== false)
    .map((rule) => {
      let amount = rule.kind === 'percent'
        ? Math.round(((rule.base === 'gross' ? earnedGross : earnedBasic) * Number(rule.value || 0)) / 100)
        : Math.round(Number(rule.value || 0))
      if (rule.cap !== null && rule.cap !== undefined && rule.cap !== '') amount = Math.min(amount, Number(rule.cap))
      // Nothing earned, nothing deducted (e.g. a whole month unpaid).
      if (earnedGross <= 0) amount = 0
      return { name: rule.name, amount: Math.max(0, amount) }
    })
}

export const MAX_DEDUCTION_RULES = 10

/* Checks the rules from the Settings page: '' or what is wrong. */
export function deductionRulesProblem(rules) {
  if (!Array.isArray(rules)) return 'Deductions must be a list'
  if (rules.length > MAX_DEDUCTION_RULES) return `At most ${MAX_DEDUCTION_RULES} deductions`
  const names = new Set()
  for (const [index, rule] of rules.entries()) {
    const label = `Deduction ${index + 1}`
    const name = String(rule?.name ?? '').trim()
    if (!name) return `${label} needs a name`
    if (name.length > 60) return `${label}: the name can be at most 60 characters`
    if (names.has(name.toLowerCase())) return `There are two deductions called “${name}”`
    names.add(name.toLowerCase())

    const value = Number(rule.value)
    if (rule.kind === 'percent') {
      if (!(value > 0 && value <= 100) || Math.round(value * 100) !== value * 100) {
        return `${name}: the percentage must be more than 0 and at most 100 (up to 2 decimals)`
      }
      if (!['basic', 'gross'].includes(rule.base)) return `${name}: choose whether it is a percentage of basic or of gross pay`
    } else if (rule.kind === 'fixed') {
      if (!Number.isInteger(value) || value <= 0) return `${name}: the amount must be a whole number more than 0`
    } else {
      return `${name}: choose a percentage or a fixed amount`
    }

    const hasCap = rule.cap !== null && rule.cap !== undefined && rule.cap !== ''
    if (hasCap && (!Number.isInteger(Number(rule.cap)) || Number(rule.cap) <= 0)) {
      return `${name}: the monthly maximum must be a whole number more than 0, or empty`
    }
  }
  return ''
}

/* The rules as saved: trimmed, numbers as numbers, only known fields. */
export const cleanDeductionRules = (rules) =>
  rules.map((rule) => ({
    name: String(rule.name).trim(),
    kind: rule.kind,
    value: Number(rule.value),
    base: rule.kind === 'percent' ? rule.base : null,
    cap: rule.cap === null || rule.cap === undefined || rule.cap === '' ? null : Number(rule.cap),
    enabled: rule.enabled !== false,
  }))
