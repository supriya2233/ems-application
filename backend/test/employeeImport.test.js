import test from 'node:test'
import assert from 'node:assert/strict'

import { parseCsv } from '../src/services/csv.js'
import {
  MAX_IMPORT_ROWS,
  initialsOf,
  mapColumns,
  parseDay,
  parseEmploymentType,
  readImportFile,
  unguard,
} from '../src/services/employeeImport.js'

// ---------- CSV reader ----------

test('csv: plain rows, Windows line endings, blank lines skipped', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n\r\n3,4\r\n'), [
    { line: 1, cells: ['a', 'b'] },
    { line: 2, cells: ['1', '2'] },
    { line: 4, cells: ['3', '4'] },
  ])
})

test('csv: quotes, commas and line breaks inside a quoted cell', () => {
  const rows = parseCsv('name,note\n"Sharma, Priya","said ""hi""\nthen left"\nnext,row')
  assert.deepEqual(rows[1], { line: 2, cells: ['Sharma, Priya', 'said "hi"\nthen left'] })
  assert.deepEqual(rows[2], { line: 4, cells: ['next', 'row'] }) // line counts the break inside quotes
})

test('csv: Excel byte-order mark is removed; unquoted cells are trimmed', () => {
  assert.deepEqual(parseCsv('﻿name , email\n Priya ,p@x.in')[0].cells, ['name', 'email'])
  assert.deepEqual(parseCsv('﻿name , email\n Priya ,p@x.in')[1].cells, ['Priya', 'p@x.in'])
})

test('csv: empty trailing cells are kept, old Mac line endings work', () => {
  assert.deepEqual(parseCsv('a,b,c\r1,,\r').map((row) => row.cells), [['a', 'b', 'c'], ['1', '', '']])
})

test('csv: an unclosed quote is an error naming the line', () => {
  assert.throws(() => parseCsv('a,b\n"open,2\n3,4'), /line 2/)
})

// ---------- small helpers ----------

test('dates: ISO and day-first forms; impossible dates rejected', () => {
  assert.equal(parseDay('2024-03-15'), '2024-03-15')
  assert.equal(parseDay('2024/3/5'), '2024-03-05')
  assert.equal(parseDay('15/03/2024'), '2024-03-15')
  assert.equal(parseDay('5-3-2024'), '2024-03-05')
  assert.equal(parseDay('15.03.2024'), '2024-03-15')
  assert.equal(parseDay('31/02/2024'), '')
  assert.equal(parseDay('03/15/2024'), '') // month-first is not accepted
  assert.equal(parseDay('15 March 2024'), '')
  assert.equal(parseDay(''), '')
})

test('employment type: forgiving spelling, empty means Full-time', () => {
  assert.equal(parseEmploymentType(''), 'Full-time')
  assert.equal(parseEmploymentType('full time'), 'Full-time')
  assert.equal(parseEmploymentType('PART-TIME'), 'Part-time')
  assert.equal(parseEmploymentType('contractor'), 'Contract')
  assert.equal(parseEmploymentType('freelance'), '')
})

test('headings: aliases map to fields, unknown columns are listed', () => {
  const { columns, ignoredColumns, missing } = mapColumns(['Full Name', 'E-mail', 'Designation', 'Dept', 'Date of Joining', 'Employee ID'])
  assert.deepEqual(columns, { name: 0, email: 1, role: 2, department: 3, joiningDate: 4 })
  assert.deepEqual(ignoredColumns, ['Employee ID'])
  assert.deepEqual(missing, [])
  assert.deepEqual(mapColumns(['name', 'email']).missing, ['role', 'department', 'joiningDate'])
})

test('formula guard from our own export is removed; initials', () => {
  assert.equal(unguard("'+91 98765 43210"), '+91 98765 43210')
  assert.equal(unguard("'=SUM(A1)"), '=SUM(A1)')
  assert.equal(unguard("O'Brien"), "O'Brien")
  assert.equal(initialsOf('priya  sharma'), 'PS')
  assert.equal(initialsOf('Rahul'), 'R')
})

// ---------- whole file ----------

const context = () => ({
  departments: ['Engineering', 'Human Resources'],
  existingEmails: new Map([['neha.kapoor@acme-demo.in', 'Neha Kapoor']]),
  knownPeople: new Set(['neha kapoor', 'emp001']),
  today: '2026-12-22',
})
const HEADER = 'name,email,role,department,joiningDate,phone,employmentType,manager'
const read = (lines, ctx = context()) => readImportFile(parseCsv([HEADER, ...lines].join('\n')), ctx)

test('import: a valid file is ready; values are normalised', () => {
  const result = read([
    'Priya Sharma,Priya.Sharma@Acme-Demo.in,Engineer,engineering,15/03/2024,+91 98765 43210,full time,Neha Kapoor',
    'Arjun Mehta,arjun@acme-demo.in,Lead,Engineering,2026-12-22,,,EMP001',
  ])
  assert.equal(result.summary.ready, true)
  assert.equal(result.summary.total, 2)
  assert.deepEqual(result.rows[0].values, {
    name: 'Priya Sharma',
    email: 'priya.sharma@acme-demo.in',
    role: 'Engineer',
    department: 'Engineering',
    joiningDate: '2024-03-15',
    phone: '+91 98765 43210',
    employmentType: 'Full-time',
    manager: 'Neha Kapoor',
  })
  assert.equal(result.rows[1].values.employmentType, 'Full-time') // today is allowed
})

test('import: each mistake is reported on its own line; nothing is ready', () => {
  const result = read([
    ',not-an-email,,Engineering,2024-01-01,,,', // line 2
    'Riya Bose,neha.kapoor@acme-demo.in,QA,Enginering,2024-01-01,,,', // line 3
    'Kabir Shah,kabir@acme-demo.in,QA,Engineering,2027-01-10,abc,freelance,', // line 4
    'Kabir Two,KABIR@acme-demo.in,QA,Engineering,31/02/2024,,,Kabir Two', // line 5
  ])
  assert.equal(result.summary.ready, false)
  assert.equal(result.summary.withErrors, 4)

  const [missing, taken, future, repeat] = result.rows
  assert.equal(missing.line, 2)
  assert.ok(missing.errors.includes('name is missing'))
  assert.ok(missing.errors.includes('role is missing'))
  assert.ok(missing.errors.some((e) => e.includes("doesn't look like an email")))

  assert.ok(taken.errors.some((e) => e.includes('already belongs to Neha Kapoor')))
  assert.ok(taken.errors.some((e) => e.includes('"Enginering" doesn\'t exist') && e.includes('Engineering, Human Resources')))

  assert.ok(future.errors.some((e) => e.includes('in the future')))
  assert.ok(future.errors.some((e) => e.startsWith('phone')))
  assert.ok(future.errors.some((e) => e.startsWith('employmentType')))

  assert.ok(repeat.errors.some((e) => e.includes('also used on line 4')))
  assert.ok(repeat.errors.some((e) => e.includes("isn't a date")))
  assert.ok(repeat.errors.includes('manager is the same person'))
})

test('import: unknown manager is a warning; a manager later in the file is fine', () => {
  const result = read([
    'Priya Sharma,priya@acme-demo.in,Engineer,Engineering,2024-01-01,,,Arjun Mehta',
    'Arjun Mehta,arjun@acme-demo.in,Lead,Engineering,2024-01-01,,,Someone Else',
  ])
  assert.equal(result.summary.ready, true)
  assert.deepEqual(result.rows[0].warnings, [])
  assert.equal(result.rows[1].warnings.length, 1)
  assert.match(result.summary.message, /2 people ready to import \(1 warning\)/)
})

test('import: no departments in EMS yet means any department is accepted', () => {
  const result = read(['Priya Sharma,priya@acme-demo.in,Engineer,Anything,2024-01-01,,,'], { ...context(), departments: [] })
  assert.equal(result.summary.ready, true)
})

test('import: file-level problems', () => {
  assert.match(readImportFile([], context()).summary.message, /empty/)
  assert.match(readImportFile(parseCsv('name,email\nA,a@b.in'), context()).summary.message, /Missing: role, department, joiningDate/)
  assert.match(read([]).summary.message, /no people/)

  const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `P ${i},p${i}@x.in,R,Engineering,2024-01-01,,,`)
  const result = read(many)
  assert.equal(result.summary.ready, false)
  assert.match(result.summary.message, new RegExp(`at most ${MAX_IMPORT_ROWS}`))
  assert.equal(result.rows.length, 0)
})

// ---------- the sample files in /samples ----------

import { readFileSync } from 'node:fs'

const demoCompany = () => ({
  departments: ['Design', 'Engineering', 'Finance', 'Human Resources', 'Operations', 'Sales'],
  existingEmails: new Map([['neha.kapoor@acme-demo.in', 'Neha Kapoor'], ['arjun.mehta@acme-demo.in', 'Arjun Mehta']]),
  knownPeople: new Set(['arjun mehta', 'kavya iyer', 'neha kapoor', 'rohan das', 'meera pillai', 'vikram singh']),
  today: '2026-12-22',
})
const sample = (name) => readImportFile(parseCsv(readFileSync(new URL(`../../samples/${name}`, import.meta.url), 'utf8')), demoCompany())

test('samples: employees-sample.csv imports cleanly into the demo company', () => {
  const { summary } = sample('employees-sample.csv')
  assert.deepEqual(summary, { ...summary, total: 50, withErrors: 0, withWarnings: 0, ready: true })
})

test('samples: employees-with-errors.csv has one problem per row, as samples/README.md says', () => {
  const { rows, summary } = sample('employees-with-errors.csv')
  assert.equal(summary.ready, false)
  assert.equal(summary.withErrors, 10)
  assert.equal(summary.withWarnings, 1)

  const firstIssue = rows.map((row) => [row.line, row.errors[0] ?? row.warnings[0] ?? 'ok'])
  const expected = [
    [2, 'ok'],
    [3, 'email is missing'],
    [4, "doesn't look like an email"],
    [5, '"Enginering" doesn\'t exist'],
    [6, 'in the future'],
    [7, "isn't a date"],
    [8, 'also used on line 2'],
    [9, 'employmentType "Freelance"'],
    [10, 'phone "call reception"'],
    [11, 'already belongs to Neha Kapoor'],
    [12, 'manager "Someone Who Left"'],
    [13, 'name is missing'],
  ]
  expected.forEach(([line, text], index) => {
    assert.equal(firstIssue[index][0], line)
    assert.ok(firstIssue[index][1].includes(text), `line ${line}: "${firstIssue[index][1]}" should mention "${text}"`)
  })
  // Exactly one problem on every broken row except the last (two fields missing there).
  rows.slice(1, 11).forEach((row) => assert.equal(row.errors.length + row.warnings.length, 1, `line ${row.line}: ${row.errors}`))
})
