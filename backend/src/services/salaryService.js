import Employee from '../models/Employee.js'
import Payroll from '../models/Payroll.js'
import Salary from '../models/Salary.js'
import { AppError } from '../middleware/errorHandler.js'
import { publish } from './events.js'
import { todayKey } from './leaveRules.js'
import { recalculateAfterSalaryChange } from './payrollService.js'
import { addMonths, describeHistory, monthKey, salaryInForce, salaryProblem } from './salaryRules.js'
import { formatMoney as money } from './money.js'
import { inTransaction } from './transactions.js'
import { salariesOf } from './salaryStore.js'

const monthName = (key) => {
  const [year, month] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

async function findEmployee(employeeId) {
  const employee = await Employee.findOne({ employeeId: String(employeeId ?? '') }).lean()
  if (!employee) throw new AppError(404, 'Employee not found')
  return employee
}

async function payslipMonths(employeeId) {
  const payslips = await Payroll.find({ employeeId }, { month: 1, status: 1 }).lean()
  const all = payslips.map((slip) => monthKey(slip.month)).filter(Boolean)
  const processed = payslips.filter((slip) => slip.status === 'Processed').map((slip) => monthKey(slip.month)).filter(Boolean)
  return { all, lastProcessed: processed.sort().at(-1) ?? '' }
}

/*
 * GET /api/salaries/employee/:employeeId
 * The history newest first, the current salary, and the months a new
 * entry may start in (for the form's month picker).
 */
export async function getSalaryHistory(employeeId) {
  const employee = await findEmployee(employeeId)
  const [entries, months] = await Promise.all([salariesOf(employee.employeeId), payslipMonths(employee.employeeId)])
  const today = todayKey()
  const history = describeHistory(entries, { today, payslipMonths: months.all })

  const joiningMonth = monthKey(employee.joiningDate)
  const earliest = months.lastProcessed ? addMonths(months.lastProcessed, 1) : joiningMonth

  return {
    employeeId: employee.employeeId,
    name: employee.name,
    joiningMonth,
    current: history.find((entry) => entry.current) ?? null,
    history,
    lastProcessedMonth: months.lastProcessed,
    allowedMonths: { from: earliest > joiningMonth ? earliest : joiningMonth, to: addMonths(monthKey(today), 12) },
  }
}

const whole = (value) => (value === '' || value === null || value === undefined ? 0 : Number(value))

/*
 * POST /api/salaries
 * Saves a new entry, then works out again any unpaid payslip it
 * affects. One activity entry (payroll module: admins only).
 */
async function createSalaryNow(input, { actor } = {}) {
  const employee = await findEmployee(input?.employeeId)
  const [existing, months] = await Promise.all([salariesOf(employee.employeeId), payslipMonths(employee.employeeId)])

  const entry = {
    employeeId: employee.employeeId,
    effectiveMonth: monthKey(input.effectiveMonth),
    basic: whole(input.basic),
    allowances: whole(input.allowances),
    deductions: whole(input.deductions),
    reason: input.reason,
    note: typeof input.note === 'string' ? input.note.trim() : '',
  }

  const problem = salaryProblem(entry, {
    joiningMonth: monthKey(employee.joiningDate),
    today: todayKey(),
    lastProcessedMonth: months.lastProcessed,
    existing,
  })
  if (problem) throw new AppError(400, problem)

  const previous = salaryInForce(existing, entry.effectiveMonth)
  const saved = (await Salary.create({ ...entry, createdBy: actor || 'System' })).toObject()
  const recalculated = await recalculateAfterSalaryChange(employee.employeeId, entry.effectiveMonth)

  const from = monthName(entry.effectiveMonth)
  const amounts = previous
    ? `${money(previous.basic)} → ${money(entry.basic)} basic`
    : `${money(entry.basic)} basic + ${money(entry.allowances)} allowances`
  const extra = recalculated.length
    ? `; ${recalculated.length} unpaid ${recalculated.length === 1 ? 'payslip' : 'payslips'} recalculated after salary change`
    : ''

  publish({
    type: previous ? 'payroll.salary-revised' : 'payroll.salary-set',
    module: 'payroll',
    action: previous ? 'salary-revised' : 'salary-set',
    summary: `${previous ? 'Revised' : 'Set'} ${employee.name}'s salary from ${from}: ${amounts} (${entry.reason})${extra}`,
    employeeId: employee.employeeId,
    entityId: String(saved._id),
    link: `/employees/${employee.employeeId}`,
    notify: null,
  })

  return { entry: saved, recalculated: recalculated.map(({ after }) => after) }
}

/* DELETE /api/salaries/:id — only while no payslip has been made from it. */
export async function deleteSalary(id) {
  const entry = await Salary.findById(id).lean().catch(() => null)
  if (!entry) throw new AppError(404, 'Salary entry not found')

  const months = await payslipMonths(entry.employeeId)
  if (months.all.some((month) => month >= entry.effectiveMonth)) {
    throw new AppError(
      409,
      `Payslips have already been made from this salary (${monthName(entry.effectiveMonth)} on), so it stays in the history. Add a Correction instead.`,
    )
  }

  await Salary.deleteOne({ _id: entry._id })
  const employee = await Employee.findOne({ employeeId: entry.employeeId }, { name: 1 }).lean()

  publish({
    type: 'payroll.salary-deleted',
    module: 'payroll',
    action: 'salary-deleted',
    summary: `Deleted ${employee?.name ?? entry.employeeId}'s ${entry.reason.toLowerCase()} salary entry from ${monthName(entry.effectiveMonth)} (${money(entry.basic)} basic)`,
    employeeId: entry.employeeId,
    link: `/employees/${entry.employeeId}`,
    notify: null,
  })
}

/* All or nothing: the salary entry and the unpaid payslips it changes (services/transactions.js) */
export const createSalary = (input, options) => inTransaction(() => createSalaryNow(input, options))
