/*
 * Leave business rules as pure functions (no database), so they
 * are easy to test and reuse.
 *
 * Dates are handled as calendar days in UTC: a date picked in the
 * browser ("2026-11-03") is stored as 2026-11-03T00:00:00Z, and
 * dayKey() turns any date back into "2026-11-03".
 */

const DAY_MS = 24 * 60 * 60 * 1000

export const LEAVE_TYPES = ['Annual', 'Casual', 'Medical', 'Other', 'Unpaid']

// Leave in these states does not use up days or block other requests.
export const INACTIVE_STATUSES = ['Rejected', 'Cancelled']

/* Any date (Date, ISO string, "YYYY-MM-DD") → "YYYY-MM-DD" */
export function dayKey(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

/* "YYYY-MM-DD" → Date at UTC midnight */
export function fromDayKey(key) {
  return new Date(`${key}T00:00:00.000Z`)
}

/*
 * Today's date on the server's own calendar (its time zone, which
 * can be set with the TZ environment variable, e.g. TZ=Asia/Kolkata).
 *
 * Not dayKey(new Date()): that is the UTC date, which in India is
 * still "yesterday" until 05:30 in the morning.
 */
export function todayKey(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/* Today as a stored day (UTC midnight), ready to compare with saved dates. */
export const startOfToday = (now = new Date()) => fromDayKey(todayKey(now))

/* Every calendar day from `from` to `to`, inclusive, as day keys. */
export function listDays(from, to) {
  const start = fromDayKey(dayKey(from))
  const end = fromDayKey(dayKey(to))
  const days = []

  for (let time = start.getTime(); time <= end.getTime(); time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10))
  }

  return days
}

/*
 * Working days in a range: the configured weekdays
 * (0 = Sunday … 6 = Saturday) minus company holidays.
 */
export function workingDates(from, to, { workingDays = [1, 2, 3, 4, 5], holidays = [] } = {}) {
  const holidayKeys = new Set(holidays.map((holiday) => dayKey(holiday.date ?? holiday)))

  return listDays(from, to).filter((key) => {
    const weekday = fromDayKey(key).getUTCDay()
    return workingDays.includes(weekday) && !holidayKeys.has(key)
  })
}

export function countWorkingDays(from, to, settings) {
  return workingDates(from, to, settings).length
}

/* Two inclusive date ranges share at least one day. */
export function rangesOverlap(aFrom, aTo, bFrom, bTo) {
  return dayKey(aFrom) <= dayKey(bTo) && dayKey(bFrom) <= dayKey(aTo)
}

/* Leave that still counts (not rejected / cancelled). */
export const isActiveLeave = (leave) => !INACTIVE_STATUSES.includes(leave.status)

/*
 * The first of `leaves` that overlaps the range, ignoring the
 * request being edited and rejected / cancelled ones.
 */
export function findOverlap(leaves, from, to, excludeId = null) {
  return (
    leaves.find(
      (leave) =>
        String(leave._id) !== String(excludeId) &&
        isActiveLeave(leave) &&
        rangesOverlap(leave.from, leave.to, from, to),
    ) || null
  )
}

/*
 * Balance per leave type for one employee and year.
 *
 *   allowances: { Annual: 18, Casual: 12, …, Unpaid: null }
 *               null = no limit
 *   leaves:     that employee's leave records
 *
 * A request counts towards the year in which it starts.
 * → [{ type, allowance, used, pending, unpaid, remaining }]
 *   remaining is null when there is no limit; unpaid = days taken
 *   beyond the balance as unpaid (see OVER_BALANCE_POLICIES).
 */
export function calculateBalances(leaves, allowances, year) {
  return LEAVE_TYPES.map((type) => {
    const ofType = leaves.filter(
      (leave) => leave.type === type && new Date(leave.from).getUTCFullYear() === Number(year),
    )

    const sum = (status) =>
      ofType
        .filter((leave) => leave.status === status)
        .reduce((total, leave) => total + Number(leave.days || 0), 0)

    // Days made unpaid by the "over the balance" policy don't use it up.
    const unpaid = ofType
      .filter((leave) => leave.status === 'Approved')
      .reduce((total, leave) => total + (leave.unpaidDates?.length || 0), 0)
    const used = sum('Approved') - unpaid
    const pending = sum('Pending')
    const allowance = allowances?.[type] ?? null

    return {
      type,
      allowance,
      used,
      pending,
      unpaid,
      remaining: allowance === null ? null : allowance - used,
    }
  })
}

/*
 * Who else in the department is off during a leave.
 *
 *   members:     employees of the department (not Inactive)
 *   otherLeaves: approved leave of the department overlapping
 *
 * → { teamSize, othersOff: [names], message }
 *   message is '' when nobody else is off.
 */
export function describeCoverage(leave, members, otherLeaves) {
  const names = [
    ...new Set(
      otherLeaves
        .filter(
          (other) =>
            other.employeeId !== leave.employeeId &&
            String(other._id) !== String(leave._id) &&
            other.status === 'Approved' &&
            rangesOverlap(other.from, other.to, leave.from, leave.to),
        )
        .map((other) => other.employee),
    ),
  ]

  const teamSize = members.length

  return {
    teamSize,
    othersOff: names,
    message:
      names.length === 0
        ? ''
        : `${names.length} of ${teamSize} ${leave.department} team members ${
            names.length === 1 ? 'is' : 'are'
          } already off during this time (${names.join(', ')}).`,
  }
}

/*
 * Approve, reject and cancel each have their own endpoint, so a
 * decision can't be slipped into an ordinary edit. This says whether
 * one is allowed: '' when it is, otherwise why not.
 *
 *   approve, reject   only while Pending
 *   cancel            Pending, or Approved leave that hasn't ended
 *   own leave         an employee may only withdraw their own Pending
 *                     request; only an admin may decide on their own
 */
export const LEAVE_DECISIONS = {
  approve: { to: 'Approved', from: ['Pending'] },
  reject: { to: 'Rejected', from: ['Pending'] },
  cancel: { to: 'Cancelled', from: ['Pending', 'Approved'] },
}

export function decisionProblem(leave, action, { canDecide = false, isOwn = false, isAdmin = false, today = new Date() } = {}) {
  const rule = LEAVE_DECISIONS[action]
  if (!rule) return `Unknown action "${action}"`

  if (!rule.from.includes(leave.status)) {
    return `This request is ${leave.status}, so it can’t be ${rule.to.toLowerCase()}`
  }
  if (action === 'cancel' && leave.status === 'Approved' && dayKey(leave.to) < todayKey(today)) {
    return 'This leave has already ended, so it can’t be cancelled'
  }

  if (!canDecide) {
    if (!isOwn) return 'You can only change your own leave requests'
    if (action !== 'cancel' || leave.status !== 'Pending') {
      return 'Only a manager or admin can do this. You can withdraw a request while it is still pending.'
    }
    return ''
  }

  if (isOwn && !isAdmin && action !== 'cancel') {
    return 'You can’t decide on your own leave request. Another manager or an admin has to.'
  }
  return ''
}

/*
 * What happens when leave goes over the balance (Settings):
 *   admin   anyone may request; only an admin may approve the extra days
 *   block   the request can't be sent or approved
 *   unpaid  allowed; the days beyond the balance (the last ones) are unpaid
 */
export const OVER_BALANCE_POLICIES = ['admin', 'block', 'unpaid']
export const DEFAULT_OVER_BALANCE_POLICY = 'admin'

export const policyOf = (settings) =>
  OVER_BALANCE_POLICIES.includes(settings?.overBalancePolicy) ? settings.overBalancePolicy : DEFAULT_OVER_BALANCE_POLICY

const dayWord = (count) => `${count} day${count === 1 ? '' : 's'}`

/*
 * Days a leave goes beyond the balance (0 when it fits or there is no limit).
 *   request time:  approved + pending count (two pending requests can't add up past it)
 *   approval time: approved only (pending ones may still be rejected)
 */
export function daysOver(balance, days, { countPending = false } = {}) {
  if (!balance || balance.remaining === null) return 0
  const left = balance.remaining - (countPending ? balance.pending : 0)
  return Math.max(0, Math.min(days, days - left))
}

/* Sending a request: '' or why it can't be sent. */
export function requestProblem(policy, over, type) {
  if (policy !== 'block' || over <= 0) return ''
  return `This is ${dayWord(over)} over your ${type} leave balance, and the company doesn’t allow going over it. Shorten the request or choose Unpaid leave.`
}

/* The warning shown while requesting and in the Approvals inbox. */
export function overBalanceNote(policy, over, balance) {
  if (over <= 0) return ''
  const base = `${dayWord(over)} over the ${balance.type} leave balance (${balance.remaining} left${balance.pending ? `, ${balance.pending} already requested` : ''}).`
  if (policy === 'block') return `${base} Going over the balance isn’t allowed.`
  if (policy === 'unpaid') return `${base} If approved, the last ${dayWord(over)} are unpaid.`
  return `${base} Only an admin can approve it.`
}

/*
 * Approving: { problem, unpaidDates }.
 *   dates: the leave's working days (YYYY-MM-DD, in order)
 */
export function approvalOutcome(policy, over, { isAdmin = false, dates = [], type = '' } = {}) {
  if (over <= 0) return { problem: '', unpaidDates: [] }
  if (policy === 'block') {
    return { problem: `This is ${dayWord(over)} over the ${type} leave balance, and the company doesn’t allow going over it. Reject it, or change it to Unpaid leave.`, unpaidDates: [] }
  }
  if (policy === 'admin' && !isAdmin) {
    return { problem: `This is ${dayWord(over)} over the ${type} leave balance. Only an admin can approve leave beyond the balance.`, unpaidDates: [] }
  }
  if (policy === 'unpaid') return { problem: '', unpaidDates: dates.slice(-over) }
  return { problem: '', unpaidDates: [] }
}
