/*
 * Salary history rules, as pure functions (no database).
 *
 * A salary entry says "from this month on, this person's monthly pay is":
 *   basic + allowances − regular deductions (tax, PF…), whole amounts
 *   in the company currency.
 * Months are stored as "YYYY-MM" so they sort as text.
 *
 * Decisions (agreed for Phase B):
 *   - entries are never edited; a mistake gets a Correction for the same
 *     month, which replaces the earlier entry for that month
 *   - a change starts on the 1st of a month (no splitting a month)
 *   - not before the joining month, at most 12 months ahead
 *   - never in a month that already has a Processed (paid) payslip
 *   - an entry can be deleted only while no payslip has been made from it
 */
import { parseMonth } from './payrollRules.js'

export const SALARY_REASONS = ['Joining', 'Increment', 'Promotion', 'Correction', 'Other']
export const MAX_BASIC = 10_000_000 // a month, in the company currency
export const MAX_AHEAD_MONTHS = 12
export const MAX_NOTE = 300

/* "November 2026", "2026-11", a Date or "2026-11-14" → "2026-11" ('' if not a month) */
export function monthKey(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 7)
  }
  const text = String(value ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return monthKey(new Date(`${text.slice(0, 10)}T00:00:00Z`))
  const parsed = parseMonth(text)
  return parsed ? `${parsed.year}-${String(parsed.month + 1).padStart(2, '0')}` : ''
}

/* "2026-11" + 2 → "2027-01" */
export function addMonths(key, count) {
  const [year, month] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + count, 1))
  return date.toISOString().slice(0, 7)
}

/* What a payslip would get before leave and absences: basic + allowances − regular deductions */
export const monthlyNet = (entry) => (entry ? entry.basic + entry.allowances - entry.deductions : 0)

/*
 * Newest first, the order history is shown in: by month, then by when
 * it was saved (a Correction saved later wins over the entry it fixes).
 */
export function sortHistory(entries) {
  return [...entries].sort(
    (a, b) =>
      b.effectiveMonth.localeCompare(a.effectiveMonth) ||
      new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
  )
}

/* The entry that sets one person's pay for a month, or null. */
export function salaryInForce(entries, month) {
  const key = monthKey(month)
  return sortHistory(entries).find((entry) => entry.effectiveMonth <= key) ?? null
}

/*
 * History as shown on the profile: newest first, each entry with the
 * change from the one it replaced, whether it's the current salary,
 * whether a Correction has replaced it, and whether it may be deleted.
 *
 * payslipMonths: month keys this person already has payslips for.
 */
export function describeHistory(entries, { today, payslipMonths = [] }) {
  const sorted = sortHistory(entries)
  const current = salaryInForce(sorted, today)
  const latestPayslip = [...payslipMonths].sort().at(-1) ?? ''

  return sorted.map((entry, index) => {
    // The entry this one took over from: the next older one, skipping
    // any same-month entry it corrected.
    const replaced = sorted[index + 1] ?? null
    const previous = sorted.slice(index + 1).find((item) => item.effectiveMonth < entry.effectiveMonth) ?? null
    const supersededBy = sorted.slice(0, index).find((item) => item.effectiveMonth === entry.effectiveMonth) ?? null

    return {
      ...entry,
      current: current !== null && String(current._id ?? current.id) === String(entry._id ?? entry.id),
      upcoming: entry.effectiveMonth > monthKey(today),
      corrected: Boolean(supersededBy),
      change: changeBetween(entry.reason === 'Correction' && replaced?.effectiveMonth === entry.effectiveMonth ? replaced : previous, entry),
      deletable: !latestPayslip || latestPayslip < entry.effectiveMonth,
    }
  })
}

/* { basicDiff, netDiff, percent } compared with the previous entry, or null for the first. */
export function changeBetween(previous, next) {
  if (!previous) return null
  const before = monthlyNet(previous)
  const after = monthlyNet(next)
  return {
    basicBefore: previous.basic,
    basicDiff: next.basic - previous.basic,
    netBefore: before,
    netDiff: after - before,
    percent: before > 0 ? Math.round(((after - before) / before) * 1000) / 10 : null,
  }
}

const isWhole = (value, min) => Number.isInteger(value) && value >= min

/*
 * What's wrong with a new entry, or '' when it can be saved.
 *
 * context:
 *   joiningMonth        'YYYY-MM' of the joining date
 *   today               'YYYY-MM-DD' or 'YYYY-MM' (server calendar)
 *   lastProcessedMonth  'YYYY-MM' of their latest Processed payslip, or ''
 *   existing            this person's entries (to spot a same-month repeat)
 */
export function salaryProblem(input, { joiningMonth, today, lastProcessedMonth = '', existing = [] }) {
  const { basic, allowances, deductions, effectiveMonth, reason, note = '' } = input

  if (!SALARY_REASONS.includes(reason)) return `Choose a reason: ${SALARY_REASONS.join(', ')}.`
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(effectiveMonth ?? '')) return 'Choose the month the salary starts from.'

  if (!isWhole(basic, 1)) return 'Basic pay must be a whole number, more than 0.'
  if (basic > MAX_BASIC) return 'Basic pay can be at most 10,000,000 a month.'
  if (!isWhole(allowances, 0)) return 'Allowances must be a whole number (0 or more).'
  if (!isWhole(deductions, 0)) return 'Regular deductions must be a whole number (0 or more).'
  if (deductions > basic + allowances) return 'Regular deductions can’t be more than basic plus allowances.'
  if (String(note).length > MAX_NOTE) return `Keep the note under ${MAX_NOTE} characters.`

  const name = (key) => {
    const [year, month] = key.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }

  if (joiningMonth && effectiveMonth < joiningMonth) return `The salary can’t start before they joined (${name(joiningMonth)}).`
  const latestAllowed = addMonths(monthKey(today), MAX_AHEAD_MONTHS)
  if (effectiveMonth > latestAllowed) return `Choose a month up to ${MAX_AHEAD_MONTHS} months ahead (${name(latestAllowed)} at the latest).`
  if (lastProcessedMonth && effectiveMonth <= lastProcessedMonth) {
    return `${name(lastProcessedMonth)} payroll has already been paid, so the change can start from ${name(addMonths(lastProcessedMonth, 1))} at the earliest. Back pay (arrears) isn’t supported yet.`
  }

  const sameMonth = existing.some((entry) => entry.effectiveMonth === effectiveMonth)
  if (sameMonth && reason !== 'Correction') {
    return `There is already a salary from ${name(effectiveMonth)}. To fix it, choose the reason “Correction”.`
  }
  if (!sameMonth && reason === 'Correction') {
    return `“Correction” replaces an entry for the same month, and there is none from ${name(effectiveMonth)}. Choose another reason.`
  }
  if (reason === 'Joining' && existing.length > 0) return 'This person already has a salary; choose Increment, Promotion or Other.'

  return ''
}

/*
 * Migration: rebuild a salary history from existing payslips.
 * Oldest first; a new entry whenever basic, allowances or regular
 * deductions change. Generated payslips keep regular deductions apart
 * from loss of pay (breakdown.otherDeductions); hand-made ones don't,
 * so all of their deductions count as regular.
 */
export function historyFromPayslips(payslips, { joiningMonth } = {}) {
  const months = payslips
    .map((slip) => ({ slip, key: monthKey(slip.month) }))
    .filter((item) => item.key)
    .sort((a, b) => a.key.localeCompare(b.key))

  const entries = []
  for (const { slip, key } of months) {
    const amounts = {
      basic: Math.round(Number(slip.basic) || 0),
      allowances: Math.round(Number(slip.allowances) || 0),
      deductions: Math.round(Number(slip.breakdown?.workingDays ? slip.breakdown.otherDeductions : slip.deductions) || 0),
    }
    if (amounts.basic <= 0) continue

    const last = entries.at(-1)
    if (last && last.basic === amounts.basic && last.allowances === amounts.allowances && last.deductions === amounts.deductions) continue

    entries.push({
      ...amounts,
      deductions: Math.min(amounts.deductions, amounts.basic + amounts.allowances),
      effectiveMonth: key,
      reason: !last && key === joiningMonth ? 'Joining' : 'Other',
      note: `Recovered from payslips (${slip.month})`,
    })
  }
  return entries
}
