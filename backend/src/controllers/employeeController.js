import Employee from '../models/Employee.js'
import { WRITABLE, pickFields } from '../services/fields.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { assignId } from '../services/idService.js'
import Asset from '../models/Asset.js'
import Offboarding from '../models/Offboarding.js'
import { assertDepartmentExists, employeeHistory, propagateEmployeeChange } from '../services/employeeLink.js'
import { can } from '../services/permissions.js'
import { deactivateLoginsFor } from '../services/authService.js'
import { syncEmployeeLeaveStatus } from '../services/leaveService.js'
import { getEmployeeOverview } from '../services/employeeOverview.js'
import { publishChange } from '../services/activity.js'
import { OWN_CONTACT_FIELDS, cleanContact } from '../services/contactRules.js'

export const getEmployees = async (req, res) => {
  res.status(200).json({
    success: true,
    ...(await findPage(Employee, {}, { createdAt: -1 }, req.query)),
  })
}

export const getEmployeeById = async (req, res) => {
  const employee = await Employee.findById(req.params.id)

  if (!employee) {
    return res.status(404).json({
      success: false,
      message: 'Employee not found',
    })
  }

  res.status(200).json({
    success: true,
    data: employee,
  })
}

export const createEmployee = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.employees)

  await assertDepartmentExists(body.department)
  await assignId('employees', Employee, body)

  const employee = await Employee.create(body)
  publishChange('employees', 'created', null, employee)

  res.status(201).json({
    success: true,
    message: 'Employee created successfully',
    data: employee,
  })
}

export const updateEmployee = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.employees)

  const before = await Employee.findById(req.params.id).lean()

  if (!before) {
    throw new AppError(404, 'Employee not found')
  }

  if (body.department !== undefined && body.department !== before.department) {
    await assertDepartmentExists(body.department)
  }

  const employee = await Employee.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  await propagateEmployeeChange(before, employee)

  publishChange('employees', 'updated', before, employee)

  res.status(200).json({
    success: true,
    message: 'Employee updated successfully',
    data: employee,
  })
}

/*
 * PUT /api/employees/:id/contact   { phone, address, emergencyContact }
 * Contact details only. The person themselves may change their own
 * (My space); admins anyone's. :id is the business ID (EMP001).
 */
export const updateContact = async (req, res) => {
  const mayEditAnyone = can(req.user, 'employees.write')
  if (!mayEditAnyone && req.params.id !== req.user.employeeId) {
    throw new AppError(404, 'Employee not found')
  }

  const { value, problem } = cleanContact(pickFields(req.body, OWN_CONTACT_FIELDS))
  if (problem) throw new AppError(400, problem)
  if (!Object.keys(value).length) throw new AppError(400, 'Nothing to change: send phone, address or emergencyContact.')

  const before = await Employee.findOne({ employeeId: req.params.id }).lean()
  if (!before) throw new AppError(404, 'Employee not found')

  const employee = await Employee.findOneAndUpdate({ employeeId: req.params.id }, value, {
    returnDocument: 'after',
    runValidators: true,
  })

  publishChange('employees', 'updated', before, employee)

  res.json({
    success: true,
    message: mayEditAnyone && req.params.id !== req.user.employeeId ? 'Contact details updated' : 'Your contact details are saved',
    data: employee,
  })
}

/*
 * GET /api/employees/:id/overview
 * Everything about one person, from every module, in one request.
 * :id can be the business ID (EMP001) or the database _id.
 */
export const getEmployeeOverviewHandler = async (req, res) => {
  const overview = await getEmployeeOverview(req.params.id)
  const seesEveryone = can(req.user, 'employees.read')

  // An employee may open only their own (same 404 either way, so
  // they can't probe which IDs exist).
  if (!overview || (!seesEveryone && overview.employee.employeeId !== req.user.employeeId)) {
    throw new AppError(404, 'Employee not found')
  }

  // Payslips: admins see all; the person themselves only finished
  // (Processed) ones; anyone else none.
  if (!can(req.user, 'payroll.read')) {
    overview.payroll =
      overview.employee.employeeId === req.user.employeeId
        ? overview.payroll.filter((record) => record.status === 'Processed')
        : []
  }

  res.json({
    success: true,
    data: overview,
  })
}

/*
 * DELETE /api/employees/:id
 * Only for a record with no history anywhere (e.g. added by
 * mistake). Anyone with leave, payslips, assets, documents, ... is
 * archived instead (409 with code HAS_HISTORY), so those records
 * keep pointing at a real person.
 */
export const deleteEmployee = async (req, res) => {
  const found = await Employee.findById(req.params.id).lean()

  if (!found) {
    throw new AppError(404, 'Employee not found')
  }

  const history = await employeeHistory(found.employeeId)
  const kinds = Object.entries(history)

  if (kinds.length > 0) {
    const list = kinds.map(([label, count]) => `${count} ${label}`).join(', ')
    const error = new AppError(
      409,
      `${found.name} has history (${list}), so the record can’t be deleted. Archive them instead: they become Inactive and everything stays traceable.`,
    )
    error.code = 'HAS_HISTORY'
    error.details = history
    throw error
  }

  const employee = await Employee.findByIdAndDelete(found._id)
  if (!employee) throw new AppError(404, 'Employee not found')
  await deactivateLoginsFor(employee.employeeId)

  publishChange('employees', 'deleted', employee, null)

  res.status(200).json({
    success: true,
    message: 'Employee deleted successfully',
  })
}

/*
 * POST /api/employees/:id/archive
 * Marks someone Inactive without the offboarding checklist (records
 * that should not be active any more). Their login is switched off.
 * Someone who still holds company assets or is mid-offboarding has
 * to go through Offboarding instead.
 */
export const archiveEmployee = async (req, res) => {
  const before = await Employee.findById(req.params.id).lean()
  if (!before) throw new AppError(404, 'Employee not found')
  if (before.status === 'Inactive') throw new AppError(409, `${before.name} is already inactive`)

  const [assets, openOffboarding] = await Promise.all([
    Asset.countDocuments({ employeeId: before.employeeId }),
    Offboarding.exists({ employeeId: before.employeeId, status: { $ne: 'Completed' } }),
  ])
  if (openOffboarding) {
    throw new AppError(409, `${before.name} is being offboarded. Finish or cancel that checklist instead.`)
  }
  if (assets > 0) {
    throw new AppError(
      409,
      `${before.name} still holds ${assets} asset${assets === 1 ? '' : 's'}. Use Start offboarding so they are returned, or return them first.`,
    )
  }

  const employee = await Employee.findOneAndUpdate(
    { _id: before._id, status: before.status },
    { status: 'Inactive' },
    { returnDocument: 'after' },
  )
  if (!employee) throw new AppError(409, 'Someone else changed this employee just now. Reload and try again.')

  const logins = await deactivateLoginsFor(employee.employeeId)
  publishChange('employees', 'updated', before, employee)

  res.json({
    success: true,
    message: `${employee.name} archived${logins ? ' and their login switched off' : ''}`,
    data: employee,
  })
}

/*
 * POST /api/employees/:id/restore
 * Inactive → Active again (or On Leave, if approved leave covers
 * today). A switched-off login is turned back on under Users.
 */
export const restoreEmployee = async (req, res) => {
  const before = await Employee.findById(req.params.id).lean()
  if (!before) throw new AppError(404, 'Employee not found')
  if (before.status !== 'Inactive') throw new AppError(409, `${before.name} is not inactive`)

  const employee = await Employee.findOneAndUpdate(
    { _id: before._id, status: 'Inactive' },
    { status: 'Active' },
    { returnDocument: 'after' },
  )
  if (!employee) throw new AppError(409, 'Someone else changed this employee just now. Reload and try again.')

  publishChange('employees', 'updated', before, employee)
  await syncEmployeeLeaveStatus({ employeeId: employee.employeeId })

  res.json({
    success: true,
    message: `${employee.name} is active again`,
    data: await Employee.findById(employee._id),
  })
}
