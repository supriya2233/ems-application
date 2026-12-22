/*
 * Writing CSV files in the browser (exports and templates).
 * Reading them happens on the server (backend/src/services/csv.js).
 */

/*
 * A value starting with = + - @ would run as a formula when the file is
 * opened in a spreadsheet ("CSV injection"), so it gets a ' in front.
 * The import takes the ' off again, so an export can be imported back.
 */
function cell(value) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text
}

export const toCsv = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n')

/* Saves the rows as a .csv download. The BOM makes Excel read it as UTF-8 (names like "Zoë"). */
export function downloadCsv(filename, rows) {
  const blob = new Blob(['﻿', toCsv(rows), '\r\n'], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Same headings, in the same order, as the import expects
// (backend/src/services/employeeImport.js, IMPORT_COLUMNS).
export const EMPLOYEE_CSV_HEADINGS = ['name', 'email', 'role', 'department', 'joiningDate', 'phone', 'employmentType', 'manager']

const dayKey = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

export const employeeCsvRow = (employee) => [
  employee.name,
  employee.email,
  employee.role,
  employee.department,
  dayKey(employee.joiningDate),
  employee.phone,
  employee.employmentType,
  employee.manager,
]

export const EMPLOYEE_TEMPLATE_ROWS = [
  EMPLOYEE_CSV_HEADINGS,
  ['Priya Sharma', 'priya.sharma@example.com', 'Software Engineer', 'Engineering', '2024-03-15', '+91 98765 43210', 'Full-time', 'Arjun Mehta'],
]
