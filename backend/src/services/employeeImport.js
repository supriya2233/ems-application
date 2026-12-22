/*
 * Employee CSV import: the rules, as pure functions (no database).
 *
 *   readImportFile(text, context) → { columns, ignoredColumns, fileErrors, rows, summary }
 *
 * `context` is what the database knows, loaded by the controller:
 *   departments      ['Engineering', ...]  (empty = any department is accepted)
 *   existingEmails   Map email → name of the employee who has it
 *   knownPeople      Set of lower-cased employee names and IDs (for managers)
 *   today            'YYYY-MM-DD' on the server's calendar
 *
 * Decisions (agreed for Phase B):
 *   - all or nothing: any row with an error means nothing is saved
 *   - only adds people; an email already in EMS is an error
 *   - department must exist; no auto-create (typos would become departments)
 *   - everyone imported is Active, joining today or earlier
 *   - IDs come from EMS; an ID or status column is ignored
 *   - an unknown manager is only a warning
 */
import { isEmail, normalizeEmail } from './authRules.js'

export const MAX_IMPORT_ROWS = 500
export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern']

// Same order as the export and the template.
export const IMPORT_COLUMNS = [
  { key: 'name', required: true, aliases: ['name', 'fullname', 'employeename'] },
  { key: 'email', required: true, aliases: ['email', 'emailaddress', 'workemail', 'mail'] },
  { key: 'role', required: true, aliases: ['role', 'designation', 'jobtitle', 'title', 'position'] },
  { key: 'department', required: true, aliases: ['department', 'dept', 'team'] },
  { key: 'joiningDate', required: true, aliases: ['joiningdate', 'dateofjoining', 'doj', 'joindate', 'startdate'] },
  { key: 'phone', required: false, aliases: ['phone', 'mobile', 'phonenumber', 'contactnumber'] },
  { key: 'employmentType', required: false, aliases: ['employmenttype', 'type', 'contracttype'] },
  { key: 'manager', required: false, aliases: ['manager', 'reportsto', 'reportingmanager', 'linemanager'] },
]

const MAX_LENGTH = { name: 100, email: 254, role: 100, department: 100, phone: 20, manager: 100 }

const headerKey = (value) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '')

/* Which file column holds which field. Unknown columns are reported, not used. */
export function mapColumns(headerCells) {
  const columns = {}
  const ignoredColumns = []

  headerCells.forEach((cell, index) => {
    const key = headerKey(cell)
    const column = IMPORT_COLUMNS.find((item) => item.aliases.includes(key))
    if (column && columns[column.key] === undefined) columns[column.key] = index
    else if (String(cell).trim()) ignoredColumns.push(String(cell).trim())
  })

  const missing = IMPORT_COLUMNS.filter((column) => column.required && columns[column.key] === undefined).map(
    (column) => column.key,
  )

  return { columns, ignoredColumns, missing }
}

/*
 * '2024-03-15', '2024/03/15', '15/03/2024', '15-03-2024', '15.03.2024'
 * → '2024-03-15'. Day first, as dates are written in India.
 * Returns '' for anything else, including impossible dates (31/02).
 */
export function parseDay(value) {
  const text = String(value ?? '').trim()
  let year
  let month
  let day

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text)
  if (match) [, year, month, day] = match
  else {
    match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text)
    if (!match) return ''
    ;[, day, month, year] = match
  }

  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    return ''
  }
  return date.toISOString().slice(0, 10)
}

/* 'full time', 'FULLTIME', 'contractor' → the stored value, or '' */
export function parseEmploymentType(value) {
  const key = headerKey(value)
  if (!key) return 'Full-time'
  if (key === 'contractor') return 'Contract'
  if (key === 'internship' || key === 'trainee') return 'Intern'
  return EMPLOYMENT_TYPES.find((type) => headerKey(type) === key) || ''
}

/*
 * Exports put a ' in front of values starting with = + - @ so a
 * spreadsheet doesn't run them as formulas ('+91 98…' for a phone).
 * Reading our own export back, take it off again.
 */
export const unguard = (value) => (/^'[=+\-@]/.test(value) ? value.slice(1) : value)

/* "Priya Sharma" → "PS" (same as the frontend's getInitials) */
export function initialsOf(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return `${parts[0].charAt(0)}${parts.length > 1 ? parts.at(-1).charAt(0) : ''}`.toUpperCase()
}

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`

/* Check one row; `seenEmails` (email → line) finds repeats inside the file. */
function checkRow(record, columns, context, seenEmails, peopleInFile) {
  const errors = []
  const warnings = []
  const raw = (key) => (columns[key] === undefined ? '' : unguard(String(record.cells[columns[key]] ?? '').trim()))

  const values = {
    name: raw('name').replace(/\s+/g, ' '),
    email: normalizeEmail(raw('email')),
    role: raw('role'),
    department: raw('department'),
    joiningDate: '',
    phone: raw('phone'),
    employmentType: '',
    manager: raw('manager').replace(/\s+/g, ' '),
  }

  for (const column of IMPORT_COLUMNS) {
    if (column.required && column.key !== 'joiningDate' && !values[column.key]) errors.push(`${column.key} is missing`)
  }
  for (const [key, max] of Object.entries(MAX_LENGTH)) {
    if (values[key].length > max) errors.push(`${key} is longer than ${max} characters`)
  }

  if (values.email) {
    if (!isEmail(values.email)) errors.push(`email "${values.email}" doesn't look like an email address`)
    else if (context.existingEmails.has(values.email)) {
      errors.push(`email ${values.email} already belongs to ${context.existingEmails.get(values.email)} in EMS`)
    } else if (seenEmails.has(values.email)) {
      errors.push(`email ${values.email} is also used on line ${seenEmails.get(values.email)}`)
    } else {
      seenEmails.set(values.email, record.line)
    }
  }

  if (values.department && context.departments.length > 0) {
    const match = context.departments.find((name) => name.toLowerCase() === values.department.toLowerCase())
    if (match) values.department = match
    else errors.push(`department "${values.department}" doesn't exist. Use one of: ${context.departments.join(', ')}`)
  }

  const joining = raw('joiningDate')
  if (!joining) errors.push('joiningDate is missing')
  else {
    values.joiningDate = parseDay(joining)
    if (!values.joiningDate) errors.push(`joiningDate "${joining}" isn't a date. Use 2024-03-15 or 15/03/2024`)
    else if (values.joiningDate > context.today) {
      errors.push(`joiningDate ${values.joiningDate} is in the future. Add people who haven't joined yet through Recruitment → Hire`)
    } else if (values.joiningDate < '1950-01-01') errors.push(`joiningDate ${values.joiningDate} is before 1950`)
  }

  if (values.phone && !/^[+\d][\d\s()-]{5,19}$/.test(values.phone)) {
    errors.push(`phone "${values.phone}" should contain only digits, spaces, + - ( )`)
  }

  values.employmentType = parseEmploymentType(raw('employmentType'))
  if (!values.employmentType) {
    errors.push(`employmentType "${raw('employmentType')}" should be one of: ${EMPLOYMENT_TYPES.join(', ')}`)
  }

  if (values.manager) {
    const key = values.manager.toLowerCase()
    if (key === values.name.toLowerCase()) errors.push('manager is the same person')
    else if (!context.knownPeople.has(key) && !peopleInFile.has(key)) {
      warnings.push(`manager "${values.manager}" isn't an employee in EMS or in this file`)
    }
  }

  return { line: record.line, values, errors, warnings }
}

export function readImportFile(records, context) {
  const fileErrors = []
  const empty = { columns: {}, ignoredColumns: [], rows: [] }

  if (records.length === 0) {
    return summarise({ ...empty, fileErrors: ['The file is empty.'] })
  }

  const [header, ...dataRows] = records
  const { columns, ignoredColumns, missing } = mapColumns(header.cells)

  if (missing.length > 0) {
    fileErrors.push(
      `The first row must be the column headings. Missing: ${missing.join(', ')}. Download the template to see the expected headings.`,
    )
    return summarise({ ...empty, ignoredColumns, fileErrors })
  }
  if (dataRows.length === 0) fileErrors.push('The file has headings but no people.')
  if (dataRows.length > MAX_IMPORT_ROWS) {
    fileErrors.push(`The file has ${dataRows.length} people; import at most ${MAX_IMPORT_ROWS} at a time. Split it into smaller files.`)
    return summarise({ ...empty, columns, ignoredColumns, fileErrors })
  }

  // A manager may be someone further down the same file.
  const peopleInFile = new Set()
  if (columns.name !== undefined) {
    for (const record of dataRows) {
      const name = String(record.cells[columns.name] ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
      if (name) peopleInFile.add(name)
    }
  }

  const seenEmails = new Map()
  const rows = dataRows.map((record) => checkRow(record, columns, context, seenEmails, peopleInFile))

  return summarise({ columns, ignoredColumns, fileErrors, rows })
}

function summarise(result) {
  const withErrors = result.rows.filter((row) => row.errors.length > 0).length
  const withWarnings = result.rows.filter((row) => row.warnings.length > 0).length
  const ready = result.fileErrors.length === 0 && withErrors === 0 && result.rows.length > 0

  return {
    ...result,
    summary: {
      total: result.rows.length,
      withErrors,
      withWarnings,
      ready,
      message: ready
        ? `${plural(result.rows.length, 'person', 'people')} ready to import${withWarnings ? ` (${plural(withWarnings, 'warning')})` : ''}.`
        : result.fileErrors[0] ||
          `${plural(withErrors, 'row')} ${withErrors === 1 ? 'has' : 'have'} errors. Fix ${withErrors === 1 ? 'it' : 'them'} in the file and upload it again; nothing is saved until every row is valid.`,
    },
  }
}
