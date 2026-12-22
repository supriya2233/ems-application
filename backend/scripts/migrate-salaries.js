/*
 * One-off: gives everyone a salary history, rebuilt from their payslips.
 *
 *   npm run migrate:salaries            show what would be created
 *   npm run migrate:salaries -- --apply create it
 *
 * Before salary histories existed, payroll copied each person's pay
 * from their last payslip. Now pay comes only from the history, so a
 * database made before that needs this once. For each employee with
 * payslips and no salary entries yet, the first payslip becomes the
 * starting entry, and every later change of basic, allowances or
 * regular deductions becomes an entry noted "Recovered from payslips".
 *
 * People who already have salary entries are left alone, so running it
 * again changes nothing. Uses MONGO_URI from backend/.env, like the server.
 */
import dotenv from 'dotenv'
import mongoose from 'mongoose'

import Employee from '../src/models/Employee.js'
import Payroll from '../src/models/Payroll.js'
import Salary from '../src/models/Salary.js'
import { historyFromPayslips, monthKey } from '../src/services/salaryRules.js'

dotenv.config()

const apply = process.argv.includes('--apply')
const uri = process.env.MONGO_URI
if (!uri) {
  console.error('MONGO_URI is not set (backend/.env)')
  process.exit(1)
}

await mongoose.connect(uri)
const database = mongoose.connection.name

const [employees, payslips, withSalary] = await Promise.all([
  Employee.find({}, { employeeId: 1, name: 1, joiningDate: 1 }).lean(),
  Payroll.find({}, { employeeId: 1, month: 1, basic: 1, allowances: 1, deductions: 1, breakdown: 1 }).lean(),
  Salary.distinct('employeeId'),
])

const hasSalary = new Set(withSalary)
const slipsBy = new Map()
for (const slip of payslips) {
  if (!slipsBy.has(slip.employeeId)) slipsBy.set(slip.employeeId, [])
  slipsBy.get(slip.employeeId).push(slip)
}

const toCreate = []
let skipped = 0
let noPayslips = 0
for (const employee of employees) {
  if (hasSalary.has(employee.employeeId)) {
    skipped += 1
    continue
  }
  const slips = slipsBy.get(employee.employeeId) ?? []
  if (slips.length === 0) {
    noPayslips += 1
    continue
  }
  const history = historyFromPayslips(slips, { joiningMonth: monthKey(employee.joiningDate) })
  for (const entry of history) toCreate.push({ ...entry, employeeId: employee.employeeId, createdBy: 'Migration', name: employee.name })
}

console.log(`Database "${database}": ${employees.length} employees`)
console.log(`  ${skipped} already have a salary history (left alone)`)
console.log(`  ${noPayslips} have no payslips: set their salary on their profile`)
console.log(`  ${new Set(toCreate.map((entry) => entry.employeeId)).size} get a history rebuilt from payslips (${toCreate.length} entries)`)
for (const entry of toCreate.slice(0, 10)) {
  console.log(`    ${entry.employeeId} ${entry.name}: from ${entry.effectiveMonth}, ₹${entry.basic.toLocaleString('en-IN')} basic (${entry.reason})`)
}
if (toCreate.length > 10) console.log(`    … and ${toCreate.length - 10} more`)

if (!apply) {
  console.log('\nNothing was changed. Run again with --apply to create these entries.')
} else if (toCreate.length > 0) {
  await Salary.insertMany(toCreate.map(({ name, ...entry }) => entry))
  console.log(`\nCreated ${toCreate.length} salary entries.`)
} else {
  console.log('\nNothing to do.')
}

await mongoose.disconnect()
