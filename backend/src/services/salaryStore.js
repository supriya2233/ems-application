import Salary from '../models/Salary.js'

/*
 * Loading salary entries, shared by the salary and payroll services
 * (kept separate so the two don't import each other).
 */

/* Map employeeId → that person's entries (all of them, any order). */
export async function salariesByEmployee(employeeIds) {
  const filter = employeeIds ? { employeeId: { $in: employeeIds } } : {}
  const entries = await Salary.find(filter).lean()
  const byEmployee = new Map()
  for (const entry of entries) {
    if (!byEmployee.has(entry.employeeId)) byEmployee.set(entry.employeeId, [])
    byEmployee.get(entry.employeeId).push(entry)
  }
  return byEmployee
}

export const salariesOf = async (employeeId) => (await salariesByEmployee([employeeId])).get(employeeId) ?? []
