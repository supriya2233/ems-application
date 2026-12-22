import Attendance from '../models/Attendance.js'
import Employee from '../models/Employee.js'
import Leave from '../models/Leave.js'
import Offboarding from '../models/Offboarding.js'
import Payroll from '../models/Payroll.js'
import { AppError } from '../middleware/errorHandler.js'
import { publishChange } from './activity.js'
import { publish } from './events.js'
import { dayKey, fromDayKey, startOfToday, workingDates } from './leaveRules.js'
import {
  absentDays,
  calculatePay,
  employedWorkingDays,
  monthBounds,
  monthOf,
  payrollMonths,
  unpaidLeaveDays,
} from './payrollRules.js'
import { getSettings } from './settingsService.js'
import { monthKey, salaryInForce } from './salaryRules.js'
import { formatMoney } from './money.js'
import { salariesByEmployee, salariesOf } from './salaryStore.js'


/* Months for the picker (newest first). */
export async function getPayrollMonths(today = startOfToday()) {
  const existing = await Payroll.distinct('month')
  return payrollMonths(today, existing)
}

/*
 * The pay for a month comes from the person's salary history: the
 * entry in force that month (services/salaryRules.js). There is no
 * other source: payslips never copy each other.
 */
function salaryFor(entries, month) {
  const entry = salaryInForce(entries ?? [], month)
  if (!entry) return null

  const [year, number] = entry.effectiveMonth.split('-').map(Number)
  const from = new Date(Date.UTC(year, number - 1, 1)).toLocaleString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return {
    basic: entry.basic,
    allowances: entry.allowances || 0,
    otherDeductions: entry.deductions || 0,
    source: `${entry.reason}, from ${from}`,
  }
}

/* Everything one month's calculation needs, loaded in parallel. */
async function loadMonthData(bounds, employeeIds) {
  const start = fromDayKey(bounds.startKey)
  const end = fromDayKey(bounds.endKey)
  const inList = employeeIds ? { employeeId: { $in: employeeIds } } : {}

  const [settings, leaves, attendance, offboardings] = await Promise.all([
    getSettings(),
    Leave.find({ ...inList, $or: [{ type: 'Unpaid' }, { 'unpaidDates.0': { $exists: true } }], status: 'Approved', from: { $lte: end }, to: { $gte: start } }).lean(),
    Attendance.find({ ...inList, status: 'Absent', date: { $gte: start, $lte: end } }).lean(),
    Offboarding.find(inList).sort({ createdAt: -1 }).lean(),
  ])

  const byEmployee = (records) =>
    records.reduce((map, record) => {
      map[record.employeeId] = map[record.employeeId] || []
      map[record.employeeId].push(record)
      return map
    }, {})

  return {
    settings,
    leaves: byEmployee(leaves),
    attendance: byEmployee(attendance),
    // The newest offboarding decides the last working day.
    lastDay: Object.fromEntries(
      [...offboardings].reverse().map((record) => [record.employeeId, record.lastWorkingDay]),
    ),
  }
}

/* The full calculation for one employee in one month. */
function calculateFor(employee, salary, bounds, data, { lastWorkingDay } = {}) {
  const lastDay = lastWorkingDay ?? data.lastDay[employee.employeeId]
  const monthDays = workingDates(bounds.startKey, bounds.endKey, data.settings)
  const employed = employedWorkingDays(bounds, data.settings, {
    joiningDate: employee.joiningDate,
    lastWorkingDay: lastDay,
  })
  const leaves = data.leaves[employee.employeeId] || []

  return calculatePay({
    ...salary,
    workingDays: monthDays.length,
    employedDays: employed.length,
    unpaidDays: unpaidLeaveDays(leaves, employed),
    absentDays: absentDays(data.attendance[employee.employeeId] || [], employed, leaves),
    rules: data.settings.deductionRules || [],
  })
}

/*
 * POST /api/payroll/generate { month, preview: true }
 * One row per employee: either the calculation, or why they are
 * skipped. Nothing is saved.
 */
export async function previewPayroll(month) {
  const bounds = monthBounds(month)
  if (!bounds) throw new AppError(400, 'Choose a month, e.g. "November 2026"')

  const [employees, existing, salaries, data] = await Promise.all([
    Employee.find().sort({ employeeId: 1 }).lean(),
    Payroll.find({ month: bounds.label }).lean(),
    salariesByEmployee(),
    loadMonthData(bounds),
  ])

  const already = new Map(existing.map((record) => [record.employeeId, record]))

  const rows = employees.map((employee) => {
    const base = {
      employeeId: employee.employeeId,
      name: employee.name,
      department: employee.department,
      status: employee.status,
    }
    const lastDay = data.lastDay[employee.employeeId]

    if (already.has(employee.employeeId)) {
      return { ...base, state: 'exists', reason: `Already has ${bounds.label} payroll (${formatMoney(already.get(employee.employeeId).net)})` }
    }
    if (dayKey(employee.joiningDate) > bounds.endKey) {
      return { ...base, state: 'skipped', reason: 'Joins after this month' }
    }
    if (lastDay && dayKey(lastDay) < bounds.startKey) {
      return { ...base, state: 'skipped', reason: 'Left before this month' }
    }
    if (employee.status === 'Inactive' && !lastDay) {
      return { ...base, state: 'skipped', reason: 'Inactive' }
    }

    const salary = salaryFor(salaries.get(employee.employeeId), bounds.label)
    if (!salary) {
      return {
        ...base,
        state: 'needs-salary',
        reason: `No salary set for ${bounds.label}`,
        joiningDate: employee.joiningDate,
      }
    }

    const pay = calculateFor(employee, salary, bounds, data)

    return {
      ...base,
      state: 'ready',
      salarySource: salary.source,
      basic: salary.basic,
      allowances: salary.allowances,
      lastWorkingDay: lastDay && dayKey(lastDay) <= bounds.endKey ? lastDay : null,
      ...pay,
    }
  })

  const ready = rows.filter((row) => row.state === 'ready')

  return {
    month: bounds.label,
    workingDays: workingDates(bounds.startKey, bounds.endKey, data.settings).length,
    rows,
    totals: {
      people: ready.length,
      gross: ready.reduce((sum, row) => sum + row.gross, 0),
      deductions: ready.reduce((sum, row) => sum + row.deductions, 0),
      net: ready.reduce((sum, row) => sum + row.net, 0),
    },
  }
}

/* POST /api/payroll/generate { month } → creates Draft records */
export async function generatePayroll(month) {
  const preview = await previewPayroll(month)
  const ready = preview.rows.filter((row) => row.state === 'ready')

  if (ready.length === 0) {
    throw new AppError(409, `Nobody to generate for ${preview.month}. Check the list for the reasons.`)
  }

  const docs = ready.map((row) => ({
      employeeId: row.employeeId,
      employeeName: row.name,
      department: row.department,
      month: preview.month,
      basic: row.basic,
      allowances: row.allowances,
      deductions: row.deductions,
      net: row.net,
      status: 'Draft',
      type: row.lastWorkingDay ? 'Final settlement' : 'Regular',
      breakdown: row.breakdown,
    }))

  // The unique { employeeId, month } index is the real guard: if a
  // second request inserted some of these first, keep the ones that
  // went in and skip the duplicates instead of failing the batch.
  let created
  try {
    created = await Payroll.insertMany(docs, { ordered: false })
  } catch (error) {
    const duplicatesOnly =
      error.code === 11000 ||
      (Array.isArray(error.writeErrors) && error.writeErrors.every((item) => (item.code ?? item.err?.code) === 11000))
    if (!duplicatesOnly) throw error
    created = error.insertedDocs ?? []
    if (created.length === 0) {
      throw new AppError(409, `${preview.month} payroll was already generated for these people`)
    }
  }

  // One event for the batch instead of one per person.
  publish({
    type: 'payroll.generated',
    module: 'payroll',
    action: 'generated',
    summary: `Generated ${preview.month} payroll for ${created.length} ${created.length === 1 ? 'person' : 'people'} (${formatMoney(preview.totals.net)} net)`,
    link: '/payroll',
    notify: {
      title: 'Payroll generated',
      message: `${preview.month}: ${created.length} draft ${created.length === 1 ? 'record' : 'records'}, ${formatMoney(preview.totals.net)} net. Review, then run payroll.`,
      tone: 'info',
    },
  })

  return { month: preview.month, created, preview }
}

/*
 * Work a not-yet-paid record out again from today's data: the salary
 * in force for its month, plus leave and attendance (e.g. unpaid leave
 * approved after it was generated). Returns the updated record, or
 * null when it was processed in the meantime (paid records are final).
 */
async function recalculateRecord(before, { backToDraft = false } = {}) {
  const employee = await Employee.findOne({ employeeId: before.employeeId }).lean()
  if (!employee) throw new AppError(409, `Employee ${before.employeeId} no longer exists`)

  const bounds = monthBounds(before.month)
  if (!bounds) throw new AppError(409, `“${before.month}” isn’t a month this page can calculate`)

  const salary = salaryFor(await salariesOf(employee.employeeId), bounds.label)
  if (!salary) {
    throw new AppError(409, `${employee.name} has no salary for ${bounds.label}. Set one on their profile first.`)
  }

  // calculateFor already stops at a leaver's last working day.
  const data = await loadMonthData(bounds, [employee.employeeId])
  const pay = calculateFor(employee, salary, bounds, data)

  const changes = {
    basic: salary.basic,
    allowances: salary.allowances,
    deductions: pay.deductions,
    net: pay.net,
    breakdown: pay.breakdown,
    ...(backToDraft && before.status === 'Pending' && { status: 'Draft' }),
  }

  return Payroll.findOneAndUpdate(
    { _id: before._id, status: { $ne: 'Processed' } },
    changes,
    { returnDocument: 'after', runValidators: true },
  ).lean()
}

/* POST /api/payroll/:id/recalculate */
export async function recalculatePayroll(id) {
  const before = await Payroll.findById(id).lean()
  if (!before) throw new AppError(404, 'Payroll record not found')
  if (before.status === 'Processed') {
    throw new AppError(409, 'This payroll is already processed, so it can’t change')
  }

  const after = await recalculateRecord(before)
  if (!after) throw new AppError(409, 'This payroll is already processed, so it can’t change')

  publishChange('payroll', 'updated', before, after, { notify: false })
  return after
}

/*
 * After a salary change from `fromMonth` ('YYYY-MM'): every Draft or
 * Pending payslip of that person from then on is worked out again.
 * Pending ones go back to Draft so whoever approves sees the new amount.
 * Returns the updated records.
 */
export async function recalculateAfterSalaryChange(employeeId, fromMonth) {
  const unpaid = await Payroll.find({ employeeId, status: { $in: ['Draft', 'Pending'] } }).lean()
  const affected = unpaid.filter((record) => monthKey(record.month) >= fromMonth)

  const updated = []
  for (const before of affected) {
    const after = await recalculateRecord(before, { backToDraft: true })
    if (after) updated.push({ before, after })
  }
  return updated
}

/*
 * After the company deductions change (Settings): every Draft or Pending
 * payslip is worked out again; Pending ones go back to Draft.
 * People with no salary for that month are skipped (counted in `skipped`).
 */
export async function recalculateUnpaidPayslips() {
  const unpaid = await Payroll.find({ status: { $in: ['Draft', 'Pending'] } }).lean()
  let updated = 0
  let skipped = 0
  for (const before of unpaid) {
    try {
      const after = await recalculateRecord(before, { backToDraft: true })
      if (after) {
        updated += 1
        publishChange('payroll', 'updated', before, after, { notify: false })
      }
    } catch (error) {
      if (!(error instanceof AppError)) throw error
      skipped += 1
    }
  }
  return { updated, skipped }
}

/*
 * The final, pro-rated pay of someone leaving: the month of their
 * last working day, counting only the days up to it. Re-uses that
 * month's record when there is one (unless already processed).
 */
export async function createFinalSettlement(employee, lastWorkingDay) {
  const month = monthOf(lastWorkingDay)
  const bounds = monthBounds(month)

  const existing = await Payroll.findOne({ employeeId: employee.employeeId, month }).lean()
  if (existing?.status === 'Processed') return existing

  const salary = salaryFor(await salariesOf(employee.employeeId), month)
  if (!salary) {
    throw new AppError(409, `${employee.name} has no salary for ${month} to base the settlement on. Set one on their profile first.`)
  }

  const data = await loadMonthData(bounds, [employee.employeeId])
  const pay = calculateFor(employee, salary, bounds, data, { lastWorkingDay })

  const fields = {
    basic: salary.basic,
    allowances: salary.allowances,
    deductions: pay.deductions,
    net: pay.net,
    breakdown: pay.breakdown,
    type: 'Final settlement',
  }

  if (existing) {
    // Only touch the record while it is still not processed: another
    // request may have run payroll since we read it.
    const after = await Payroll.findOneAndUpdate(
      { _id: existing._id, status: { $ne: 'Processed' } },
      fields,
      { returnDocument: 'after', runValidators: true },
    ).lean()
    if (!after) return Payroll.findById(existing._id).lean()
    publishChange('payroll', 'updated', existing, after, { notify: false })
    return after
  }

  // Atomic upsert: if a concurrent request created this month's record
  // a moment ago, update that one instead of inserting a duplicate.
  const result = await Payroll.findOneAndUpdate(
    { employeeId: employee.employeeId, month, status: { $ne: 'Processed' } },
    {
      $set: fields,
      $setOnInsert: {
        employeeName: employee.name,
        department: employee.department,
        status: 'Pending',
      },
    },
    { upsert: true, returnDocument: 'after', runValidators: true, includeResultMetadata: true },
  ).catch(async (error) => {
    // The month's record exists and is Processed: leave it alone.
    if (error.code === 11000) return { value: await Payroll.findOne({ employeeId: employee.employeeId, month }).lean() }
    throw error
  })

  const record = result.value?.toObject ? result.value.toObject() : result.value
  if (result.lastErrorObject?.upserted) {
    publishChange('payroll', 'created', null, record, { notify: false })
  }
  return record
}
