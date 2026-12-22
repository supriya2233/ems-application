import Attendance from '../models/Attendance.js'
import Employee from '../models/Employee.js'
import Leave from '../models/Leave.js'
import { AppError } from '../middleware/errorHandler.js'
import { publishChange } from './activity.js'
import {
  approvalOutcome,
  calculateBalances,
  daysOver,
  countWorkingDays,
  dayKey,
  describeCoverage,
  findOverlap,
  fromDayKey,
  overBalanceNote,
  policyOf,
  requestProblem,
  startOfToday,
  workingDates,
} from './leaveRules.js'
import { getSettings } from './settingsService.js'
import User from '../models/User.js'
import {
  approvalModeOf,
  chainDecision,
  firstApproverIn,
  leaveStage,
  managerChain,
  waitingFor,
} from './approvalChain.js'

const formatDay = (value) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/*
 * Called before a leave request is saved (create or edit).
 *  - dates are cleaned to whole days and `from` must not be after `to`
 *  - `days` is always counted here: working days only
 *  - an employee can't have two overlapping requests
 *
 * `current` is the saved record when editing (so missing fields
 * in an edit fall back to the saved values).
 */
export async function prepareLeave(body, current = null) {
  const employeeId = body.employeeId ?? current?.employeeId
  const fromKey = dayKey(body.from ?? current?.from)
  const toKey = dayKey(body.to ?? current?.to)

  if (!fromKey || !toKey) {
    throw new AppError(400, 'Choose a start and an end date')
  }

  if (fromKey > toKey) {
    throw new AppError(400, 'The end date can’t be before the start date')
  }

  const settings = await getSettings()
  const days = countWorkingDays(fromKey, toKey, settings)

  if (days === 0) {
    throw new AppError(400, 'Those dates are all weekends or holidays, so no leave is needed')
  }

  const existing = await Leave.find({ employeeId }).lean()
  const overlap = findOverlap(existing, fromKey, toKey, current?._id)

  if (overlap) {
    throw new AppError(
      409,
      `This overlaps another ${overlap.status.toLowerCase()} ${overlap.type} leave (${formatDay(overlap.from)} – ${formatDay(overlap.to)})`,
    )
  }

  body.from = fromDayKey(fromKey)
  body.to = fromDayKey(toKey)
  body.days = days
  delete body.workingDays

  return body
}

/*
 * How far a leave goes over its balance, under the company policy.
 *   countPending: true when requesting, false when approving
 * → { policy, balance, over, note }
 */
export async function overBalance(leave, { excludeId = leave._id, countPending = false } = {}) {
  const settings = await getSettings()
  const policy = policyOf(settings)
  const year = new Date(leave.from).getUTCFullYear()
  const balances = await getBalances(leave.employeeId, year, { excludeId })
  const balance = balances.find((item) => item.type === leave.type) || null
  const over = daysOver(balance, Number(leave.days || 0), { countPending })
  return { policy, balance, over, note: over ? overBalanceNote(policy, over, countPending ? balance : { ...balance, pending: 0 }) : '' }
}

/* Sending or editing a request: throws if the policy is "block" and it goes over. */
export async function checkRequestBalance(leave, { excludeId } = {}) {
  const { policy, over } = await overBalance(leave, { excludeId, countPending: true })
  const problem = requestProblem(policy, over, leave.type)
  if (problem) throw new AppError(409, problem)
}

/*
 * Approving (or changing an approved leave): counts approved leave only.
 * → { problem, unpaidDates, over }
 */
export async function checkApprovalBalance(leave, { isAdmin = false } = {}) {
  const { policy, over } = await overBalance(leave)
  const settings = await getSettings()
  const dates = over ? workingDates(leave.from, leave.to, settings) : []
  return { ...approvalOutcome(policy, over, { isAdmin, dates, type: leave.type }), over }
}

/* Leave balances for one employee and year. */
export async function getBalances(employeeId, year = startOfToday().getUTCFullYear(), { excludeId } = {}) {
  const [settings, leaves] = await Promise.all([
    getSettings(),
    Leave.find({ employeeId }).lean(),
  ])

  const counted = excludeId ? leaves.filter((leave) => String(leave._id) !== String(excludeId)) : leaves

  return calculateBalances(counted, settings.leaveAllowances, year)
}

/* Who else in the department is already off during this leave. */
export async function getCoverage(leave) {
  const [members, others] = await Promise.all([
    Employee.find({ department: leave.department, status: { $ne: 'Inactive' } }, { name: 1 }).lean(),
    Leave.find({
      department: leave.department,
      status: 'Approved',
      from: { $lte: new Date(leave.to) },
      to: { $gte: new Date(leave.from) },
    }).lean(),
  ])

  return describeCoverage(leave, members, others)
}

/*
 * Everything the request form shows while it is filled in:
 * working days, the balance, and any warnings. Nothing is saved.
 * Problems that would block saving come back as `error`.
 */
export async function previewLeave({ employeeId, type, from, to, excludeId }) {
  const employee = await Employee.findOne({ employeeId }).lean()

  if (!employee) {
    throw new AppError(400, `No employee with ID "${employeeId}"`)
  }

  const result = { days: 0, balance: null, policy: 'admin', overBy: 0, warnings: [], error: '' }

  try {
    const body = await prepareLeave({ employeeId, type, from, to }, excludeId ? { _id: excludeId, employeeId } : null)
    result.days = body.days
  } catch (error) {
    if (!(error instanceof AppError)) throw error
    result.error = error.message
    return result
  }

  const over = await overBalance({ employeeId, type, from, days: result.days }, { excludeId, countPending: true })
  result.balance = over.balance
  result.policy = over.policy
  result.overBy = over.over
  if (over.policy === 'block' && over.over > 0) {
    result.error = requestProblem(over.policy, over.over, type)
    return result
  }
  if (over.note) result.warnings.push(over.note)

  const coverage = await getCoverage({
    _id: excludeId,
    employeeId,
    department: employee.department,
    from,
    to,
  })
  if (coverage.message) result.warnings.push(coverage.message)

  return result
}

/*
 * Approved leave fills the attendance sheet with "On Leave" for
 * each working day. When the leave stops being approved (rejected,
 * cancelled, deleted, or its dates change) those entries go away.
 *
 * Days that already have a real attendance entry (e.g. "Present")
 * are left untouched.
 */
export async function syncLeaveAttendance(leave, { deleted = false } = {}) {
  const leaveId = String(leave._id)

  await Attendance.deleteMany({ leaveId })

  if (deleted || leave.status !== 'Approved') return 0

  const settings = await getSettings()
  const dates = workingDates(leave.from, leave.to, settings)

  const taken = await Attendance.find(
    { employeeId: leave.employeeId, date: { $in: dates.map(fromDayKey) } },
    { date: 1 },
  ).lean()
  const takenKeys = new Set(taken.map((entry) => dayKey(entry.date)))

  const entries = dates
    .filter((key) => !takenKeys.has(key))
    .map((key) => ({
      employeeId: leave.employeeId,
      employeeName: leave.employee,
      department: leave.department,
      date: fromDayKey(key),
      status: 'On Leave',
      leaveId,
    }))

  if (entries.length > 0) {
    await Attendance.insertMany(entries, { ordered: false })
  }

  return entries.length
}

/*
 * Employee status follows approved leave:
 *   Active   → On Leave  when approved leave covers today
 *   On Leave → Active    when it no longer does
 * Inactive employees are never touched.
 *
 * Pass an employeeId to check one person, or nothing for everyone.
 * Returns the number of employees whose status changed.
 */
export async function syncEmployeeLeaveStatus({ employeeId, today = startOfToday() } = {}) {
  const todayDate = fromDayKey(dayKey(today))

  const filter = { status: { $in: ['Active', 'On Leave'] } }
  if (employeeId) filter.employeeId = employeeId

  const [employees, onLeaveToday] = await Promise.all([
    Employee.find(filter).lean(),
    Leave.find({
      status: 'Approved',
      from: { $lte: todayDate },
      to: { $gte: todayDate },
      ...(employeeId && { employeeId }),
    }).distinct('employeeId'),
  ])

  const away = new Set(onLeaveToday)
  let changed = 0

  // One bulk write for everyone whose status changes (not one query
  // per person). Each update also checks the status we read, so an
  // employee who was deactivated meanwhile is left alone.
  const changes = employees
    .map((employee) => ({ employee, shouldBe: away.has(employee.employeeId) ? 'On Leave' : 'Active' }))
    .filter(({ employee, shouldBe }) => employee.status !== shouldBe)

  if (changes.length > 0) {
    await Employee.bulkWrite(
      changes.map(({ employee, shouldBe }) => ({
        updateOne: { filter: { _id: employee._id, status: employee.status }, update: { $set: { status: shouldBe } } },
      })),
      { ordered: false },
    )

    for (const { employee, shouldBe } of changes) {
      publishChange('employees', 'updated', employee, { ...employee, status: shouldBe }, { actor: 'System' })
      changed += 1
    }
  }

  return changed
}

/* Everything that follows a leave change, in one place. */
export async function afterLeaveChange(leave, { deleted = false } = {}) {
  await syncLeaveAttendance(leave, { deleted })
  await syncEmployeeLeaveStatus({ employeeId: leave.employeeId })
}

/*
 * Who decides on leave (Settings → Leave approval), from the
 * reporting lines: Employee.manager, followed upwards. Loaded once
 * per request, then used for each leave (services/approvalChain.js).
 */
export async function loadApprovalDirectory() {
  const [settings, employees, approvers] = await Promise.all([
    getSettings(),
    Employee.find({}, { employeeId: 1, name: 1, manager: 1 }).lean(),
    User.find({ active: true, role: { $in: ['manager', 'admin'] }, employeeId: { $nin: [null, ''] } }, { employeeId: 1 }).lean(),
  ])
  const nameOf = Object.fromEntries(employees.map((employee) => [employee.employeeId, employee.name]))
  return {
    mode: approvalModeOf(settings),
    nameOf,
    managerOf: Object.fromEntries(employees.map((employee) => [employee.name, employee.manager || ''])),
    approverNames: new Set(approvers.map((user) => nameOf[user.employeeId]).filter(Boolean)),
  }
}

/* { mode, employeeName, chain, firstApprover, managerApproved, stage, waitingFor } for one leave */
export function approvalContext(leave, directory) {
  const employeeName = directory.nameOf[leave.employeeId] || leave.employee
  const chain = managerChain(employeeName, directory.managerOf)
  const firstApprover = firstApproverIn(chain, directory.approverNames)
  const context = {
    mode: directory.mode,
    employeeName,
    chain,
    firstApprover,
    managerApproved: Boolean(leave.managerApproval?.at),
  }
  return { ...context, stage: leaveStage(context), waitingFor: waitingFor(context) }
}

/* May this signed-in person take this decision? → { problem, final, context } */
export async function checkChain(leave, action, user, directory) {
  const dir = directory || (await loadApprovalDirectory())
  const context = approvalContext(leave, dir)
  const approverName = dir.nameOf[user.employeeId] || ''
  const { problem, final } = chainDecision({ ...context, action, role: user.role, approverName })
  return { problem, final, context, approverName }
}
