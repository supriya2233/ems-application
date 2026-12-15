/*
 * Reporting lines for the org chart, built from each employee's
 * `manager` field (a name or an employee ID).
 *
 *   buildReportingTree(employees)
 *     → { roots, reportsOf, managerOf }
 *
 * roots      people whose manager is not another employee in the
 *            list (e.g. "Administrator", empty, or someone filtered out)
 * reportsOf  Map employee _id → [direct reports]
 * managerOf  Map employee _id → their manager (employee) or null
 *
 * Cycles (A reports to B, B reports to A) are broken so every person
 * appears exactly once.
 */

const norm = (value) => String(value ?? '').trim().toLowerCase()

export function buildReportingTree(employees = []) {
  const byKey = new Map()
  for (const employee of employees) {
    if (employee.employeeId) byKey.set(norm(employee.employeeId), employee)
    if (employee.name && !byKey.has(norm(employee.name))) byKey.set(norm(employee.name), employee)
  }

  const managerOf = new Map()
  for (const employee of employees) {
    const manager = byKey.get(norm(employee.manager))
    managerOf.set(employee._id, manager && manager._id !== employee._id ? manager : null)
  }

  // Break cycles: walk up from each person; if we come back to them,
  // make them a root.
  for (const employee of employees) {
    const seen = new Set([employee._id])
    let current = managerOf.get(employee._id)
    while (current) {
      if (seen.has(current._id)) {
        managerOf.set(employee._id, null)
        break
      }
      seen.add(current._id)
      current = managerOf.get(current._id)
    }
  }

  const reportsOf = new Map(employees.map((employee) => [employee._id, []]))
  const roots = []
  for (const employee of employees) {
    const manager = managerOf.get(employee._id)
    if (manager) reportsOf.get(manager._id).push(employee)
    else roots.push(employee)
  }

  return { roots, reportsOf, managerOf }
}
