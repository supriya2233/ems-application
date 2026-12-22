import Department from '../models/Department.js'
import Employee from '../models/Employee.js'
import { AppError } from '../middleware/errorHandler.js'
import { parseCsv } from '../services/csv.js'
import { initialsOf, readImportFile } from '../services/employeeImport.js'
import { publish } from '../services/events.js'
import { reserveIds } from '../services/idService.js'
import { inTransaction } from '../services/transactions.js'
import { fromDayKey, todayKey } from '../services/leaveRules.js'

/*
 * CSV import of employees (admins). Two steps, the same checks both times:
 *   POST /api/employees/import/preview  { csv }  → what would happen; saves nothing
 *   POST /api/employees/import          { csv }  → saves all rows, or none
 * The browser sends the file's text as JSON, so no upload library is needed.
 */

const MAX_FILE_CHARS = 900_000 // under express.json's 1 MB limit

async function checkFile(body) {
  const csv = body?.csv
  if (typeof csv !== 'string' || !csv.trim()) throw new AppError(400, 'Choose a CSV file to import.')
  if (csv.length > MAX_FILE_CHARS) throw new AppError(413, 'The file is too large. Import at most 500 people at a time.')

  let records
  try {
    records = parseCsv(csv)
  } catch (error) {
    throw new AppError(400, `This file can't be read as CSV. ${error.message}`)
  }

  const [departments, employees] = await Promise.all([
    Department.find({}, { name: 1 }).lean(),
    Employee.find({}, { email: 1, name: 1, employeeId: 1 }).lean(),
  ])

  const knownPeople = new Set()
  for (const person of employees) {
    if (person.name) knownPeople.add(person.name.toLowerCase())
    if (person.employeeId) knownPeople.add(person.employeeId.toLowerCase())
  }

  return readImportFile(records, {
    departments: departments.map((department) => department.name).sort(),
    existingEmails: new Map(employees.map((person) => [person.email, person.name])),
    knownPeople,
    today: todayKey(),
  })
}

export const previewImport = async (req, res) => {
  res.status(200).json({ success: true, data: await checkFile(req.body) })
}

export const commitImport = async (req, res) => {
  const result = await checkFile(req.body)

  if (!result.summary.ready) {
    // Same report as the preview, so the screen can show it again.
    return res.status(422).json({ success: false, code: 'IMPORT_INVALID', message: result.summary.message, data: result })
  }

  // One transaction where the database supports it (services/transactions.js);
  // otherwise the deleteMany below takes back a half-finished import.
  const { ids, count, people } = await inTransaction(async () => {
    const ids = await reserveIds('employees', Employee, result.rows.length)
    const documents = result.rows.map(({ values }, index) => ({
      employeeId: ids[index],
      name: values.name,
      initials: initialsOf(values.name),
      role: values.role,
      department: values.department,
      email: values.email,
      phone: values.phone,
      joiningDate: fromDayKey(values.joiningDate),
      employmentType: values.employmentType,
      manager: values.manager,
      status: 'Active',
    }))

    try {
      await Employee.insertMany(documents, { ordered: true })
    } catch (error) {
      // All or nothing: take back whatever got in before the failure
      // (e.g. someone added the same email in another tab a moment ago).
      await Employee.deleteMany({ employeeId: { $in: ids } }).catch(() => {})
      if (error?.code === 11000) {
        throw new AppError(409, 'Someone added one of these people while you were importing. Nothing was saved; check the file again.')
      }
      throw error
    }

    const count = documents.length
    const people = `${count} ${count === 1 ? 'employee' : 'employees'}`
    publish({
      type: 'employees.imported',
      module: 'employees',
      action: 'imported',
      summary: `Imported ${people} from a CSV file (${ids[0]}${count > 1 ? ` to ${ids.at(-1)}` : ''})`,
      link: '/employees',
      notify: {
        title: 'Employees imported',
        message: `${people} added to the directory.`,
        tone: 'success',
      },
    })
    return { ids, count, people }
  })

  res.status(201).json({
    success: true,
    message: `Imported ${people}.`,
    data: { imported: count, firstId: ids[0], lastId: ids.at(-1) },
  })
}
