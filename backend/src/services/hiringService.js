import Employee from '../models/Employee.js'
import Onboarding from '../models/Onboarding.js'
import Recruitment from '../models/Recruitment.js'
import Salary from '../models/Salary.js'
import { AppError } from '../middleware/errorHandler.js'
import { publishChange } from './activity.js'
import { assertDepartmentExists } from './employeeLink.js'
import { publish } from './events.js'
import { assignId } from './idService.js'
import { dayKey, fromDayKey, todayKey } from './leaveRules.js'
import { monthKey, salaryProblem } from './salaryRules.js'
import { formatMoney } from './money.js'
import { inTransaction } from './transactions.js'
import { prepareOnboarding } from './onboardingService.js'

const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern']

const formatDay = (value) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/* Pure (tested): checks the Hire form and fills in defaults. */
export function hireDetails(candidate, input = {}) {
  const role = String(input.role || candidate.position || '').trim()
  const department = String(input.department || candidate.department || '').trim()
  const email = String(input.email || candidate.email || '').trim().toLowerCase()
  const joiningKey = dayKey(input.joiningDate)
  const employmentType = input.employmentType || 'Full-time'

  if (!role) throw new AppError(400, 'Enter the role the candidate is hired for')
  if (!department) throw new AppError(400, 'Choose a department')
  if (!joiningKey) throw new AppError(400, 'Choose a joining date')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, 'Enter a valid work email')
  if (!EMPLOYMENT_TYPES.includes(employmentType)) {
    throw new AppError(400, `Employment type must be one of: ${EMPLOYMENT_TYPES.join(', ')}`)
  }

  return {
    name: candidate.candidateName,
    role,
    department,
    email,
    phone: String(input.phone ?? candidate.phone ?? '').trim(),
    manager: String(input.manager || '').trim(),
    joiningDate: fromDayKey(joiningKey),
    employmentType,
  }
}

/*
 * Optional starting pay from the Hire form → a "Joining" salary entry
 * from the joining month, or null when the basic was left empty.
 */
export function startingSalary(input, joiningDate) {
  const pay = input?.salary
  if (!pay || pay.basic === '' || pay.basic === null || pay.basic === undefined) return null

  const toRupees = (value) => (value === '' || value === null || value === undefined ? 0 : Number(value))
  const entry = {
    effectiveMonth: monthKey(joiningDate),
    basic: toRupees(pay.basic),
    allowances: toRupees(pay.allowances),
    deductions: toRupees(pay.deductions),
    reason: 'Joining',
    note: 'Set when hired',
  }
  const problem = salaryProblem(entry, { joiningMonth: entry.effectiveMonth, today: todayKey(), existing: [] })
  if (problem) throw new AppError(400, `Starting pay: ${problem}`)
  return entry
}

/*
 * The "Hire" action: one click does four things.
 *   1. creates the Employee (status "Onboarding")
 *   2. creates their Onboarding record with the dated checklist
 *   3. marks the candidate Hired and links the new employee
 *   4. sends one "New hire" notification
 *
 * MongoDB transactions need a replica set, which a local install
 * usually isn't, so if a later step fails the earlier ones are
 * undone by hand ("compensation").
 */
async function hireCandidateNow(candidateId, input) {
  const candidate = await Recruitment.findById(candidateId).lean()
  if (!candidate) throw new AppError(404, 'Candidate not found')

  if (candidate.status === 'Hired') {
    throw new AppError(409, `${candidate.candidateName} has already been hired${candidate.employeeId ? ` (${candidate.employeeId})` : ''}.`)
  }
  if (candidate.status !== 'Selected') {
    throw new AppError(409, `Only selected candidates can be hired. ${candidate.candidateName} is at “${candidate.status}”.`)
  }

  const details = hireDetails(candidate, input)
  const salary = startingSalary(input, details.joiningDate)
  await assertDepartmentExists(details.department)

  if (await Employee.exists({ email: details.email })) {
    throw new AppError(409, `An employee with the email ${details.email} already exists`)
  }

  // Claim the candidate atomically (Selected → Hired in one update).
  // Two Hire clicks racing each other: only one matches the filter,
  // the other gets null and stops here before creating anything.
  const claimedAt = new Date()
  const claimed = await Recruitment.findOneAndUpdate(
    { _id: candidate._id, status: 'Selected' },
    { status: 'Hired', hiredAt: claimedAt },
    { returnDocument: 'after' },
  ).lean()
  if (!claimed) {
    throw new AppError(409, `${candidate.candidateName} is already being hired or has changed status. Refresh and try again.`)
  }

  let employee = null
  let onboarding = null
  let salaryEntry = null

  try {
    // 1. Employee
    const employeeBody = { ...details, status: 'Onboarding', candidateId: candidate.candidateId }
    await assignId('employees', Employee, employeeBody)
    employee = await Employee.create(employeeBody)

    // 1b. Starting pay, if it was filled in
    if (salary) salaryEntry = await Salary.create({ ...salary, employeeId: employee.employeeId, createdBy: input.actor || 'System' })

    // 2. Onboarding checklist
    const onboardingBody = prepareOnboarding({
      employeeId: employee.employeeId,
      employeeName: employee.name,
      department: employee.department,
      joiningDate: employee.joiningDate,
      onboardingType: 'New Hire',
      candidateId: candidate.candidateId,
      notes: `Hired from recruitment (${candidate.candidateId}) for ${details.role}.`,
    })
    await assignId('onboarding', Onboarding, onboardingBody)
    onboarding = await Onboarding.create(onboardingBody)

    // 3. Candidate
    const hiredCandidate = await Recruitment.findByIdAndUpdate(
      candidate._id,
      { employeeId: employee.employeeId },
      { returnDocument: 'after' },
    ).lean()

    // 4. One notification for the whole action; the individual
    //    records go to the activity log only.
    publish({
      type: 'recruitment.hired',
      module: 'recruitment',
      action: 'hired',
      summary: `Hired ${employee.name} as ${employee.role} in ${employee.department}, joining ${formatDay(employee.joiningDate)}`,
      employeeId: employee.employeeId,
      entityId: String(candidate._id),
      link: `/employees/${employee.employeeId}`,
      notify: {
        title: 'New hire',
        message: `${employee.name} joins ${employee.department} as ${employee.role} on ${formatDay(employee.joiningDate)}. Onboarding has started.`,
        tone: 'success',
      },
    })
    publishChange('employees', 'created', null, employee, { notify: false })
    publishChange('onboarding', 'created', null, onboarding, { notify: false })
    if (salaryEntry) {
      publish({
        type: 'payroll.salary-set',
        module: 'payroll',
        action: 'salary-set',
        summary: `Set ${employee.name}'s starting salary: ${formatMoney(salary.basic)} basic + ${formatMoney(salary.allowances)} allowances (Joining)`,
        employeeId: employee.employeeId,
        entityId: String(salaryEntry._id),
        link: `/employees/${employee.employeeId}`,
        notify: null,
      })
    }

    return { employee: employee.toObject(), onboarding: onboarding.toObject(), candidate: hiredCandidate }
  } catch (error) {
    // Undo every step, newest first, so nothing is left half-done:
    // the candidate goes back to Selected and can be hired again.
    if (onboarding) await Onboarding.deleteOne({ _id: onboarding._id }).catch(() => {})
    if (salaryEntry) await Salary.deleteOne({ _id: salaryEntry._id }).catch(() => {})
    if (employee) await Employee.deleteOne({ _id: employee._id }).catch(() => {})
    await Recruitment.updateOne(
      { _id: candidate._id, status: 'Hired', hiredAt: claimedAt },
      { status: 'Selected', employeeId: '', $unset: { hiredAt: 1 } },
    ).catch((undoError) => console.error('[hire] could not reset candidate:', undoError.message))
    if (error.code === 11000 && error.keyValue?.email) {
      throw new AppError(409, `An employee with the email ${details.email} already exists`)
    }
    throw error
  }
}

/* All or nothing: employee, starting pay, onboarding and candidate (services/transactions.js) */
export const hireCandidate = (candidateId, input) => inTransaction(() => hireCandidateNow(candidateId, input))
