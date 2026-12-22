import { ownEmployeeId } from '../services/permissions.js'
import { createSalary, deleteSalary, getSalaryHistory } from '../services/salaryService.js'

/* GET /api/salaries/employee/:employeeId — admins, or the person themselves */
export const getSalaries = async (req, res) => {
  // Throws 403 for anyone else; null means "may see everyone's".
  const own = ownEmployeeId(req.user, 'payroll.read')
  const employeeId = own ?? req.params.employeeId
  if (own && own !== req.params.employeeId) {
    return res.status(403).json({ success: false, message: 'You can only see your own salary.' })
  }
  res.json({ success: true, data: await getSalaryHistory(employeeId) })
}

/* POST /api/salaries — a new entry (admins) */
export const postSalary = async (req, res) => {
  const result = await createSalary(req.body ?? {}, { actor: req.user?.name })
  const count = result.recalculated.length
  res.status(201).json({
    success: true,
    message: `Salary saved${count ? `; ${count} unpaid ${count === 1 ? 'payslip' : 'payslips'} recalculated` : ''}`,
    data: result,
  })
}

/* DELETE /api/salaries/:id (admins) */
export const removeSalary = async (req, res) => {
  await deleteSalary(req.params.id)
  res.json({ success: true, message: 'Salary entry deleted' })
}
