/*
 * Writes the sample CSV files for the employee import into /samples:
 *
 *   employees-sample.csv        50 made-up people, all valid
 *   employees-with-errors.csv   12 rows with deliberate mistakes
 *
 *   npm run samples
 *
 * Everyone is invented (no real people's data), and the files match the
 * demo company from `npm run seed:demo`: same departments, managers who
 * exist there, and no email that clashes with it. A fixed random seed
 * means the files come out identical every time.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'samples')
const DOMAIN = 'acme-demo.in'
const LATEST_JOINING = '2026-11-30' // nobody joins in the future
const SEED = 20261222

// Small seeded random generator (mulberry32): same seed, same files.
function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = random(SEED)
const pick = (list) => list[Math.floor(rand() * list.length)]
const between = (min, max) => min + Math.floor(rand() * (max - min + 1))

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Akash', 'Amrita', 'Anil', 'Anjali', 'Arnav', 'Bhavna', 'Chetan', 'Deepa',
  'Devika', 'Dhruv', 'Divya', 'Gaurav', 'Harini', 'Harsh', 'Isha', 'Jaya', 'Kiran', 'Lakshmi',
  'Manish', 'Meghna', 'Mohit', 'Nandini', 'Naveen', 'Pallavi', 'Pooja', 'Pranav', 'Rachana', 'Rajesh',
  'Ritu', 'Sachin', 'Sanjana', 'Saurabh', 'Shreya', 'Siddharth', 'Smita', 'Suresh', 'Swati', 'Tarun',
  'Uday', 'Varun', 'Vidya', 'Yash', 'Zoya', 'Farhan', 'Imran', 'Jasleen', 'Gurpreet', 'Mary',
]
const LAST_NAMES = [
  'Agarwal', 'Banerjee', 'Bhat', 'Chatterjee', 'Chopra', 'Dutta', 'Fernandes', 'Ghosh', 'Hegde', 'Jain',
  'Kaur', 'Khan', 'Krishnan', 'Malhotra', 'Menon', 'Mishra', 'Patel', 'Rao', 'Reddy', 'Saxena',
  'Sen', 'Shetty', 'Srinivasan', 'Thomas', 'Trivedi', 'Venkatesh', 'Yadav', 'Qureshi', 'Gill', 'Sinha',
]

// The demo company's people and hires: generated names must not repeat them.
const DEMO_NAMES = new Set([
  'Arjun Mehta', 'Priya Sharma', 'Rahul Verma', 'Ananya Rao', 'Karthik Nair', 'Kavya Iyer', 'Ishaan Gupta',
  'Neha Kapoor', 'Sneha Joshi', 'Rohan Das', 'Aditya Kulkarni', 'Fatima Sheikh', 'Meera Pillai',
  'Vikram Singh', 'Riya Bose', 'Tanvi Desai', 'Nikhil Bansal',
])

// Department → its head in the demo company, and the jobs in it.
const DEPARTMENTS = {
  Engineering: { head: 'Arjun Mehta', roles: ['Software Engineer', 'Senior Software Engineer', 'Backend Engineer', 'Frontend Engineer', 'QA Engineer', 'Mobile Developer', 'Data Engineer'] },
  Design: { head: 'Kavya Iyer', roles: ['Product Designer', 'UX Researcher', 'Visual Designer'] },
  'Human Resources': { head: 'Neha Kapoor', roles: ['HR Executive', 'Talent Acquisition Specialist', 'HR Generalist'] },
  Sales: { head: 'Rohan Das', roles: ['Account Executive', 'Sales Development Rep', 'Customer Success Manager', 'Key Account Manager'] },
  Finance: { head: 'Meera Pillai', roles: ['Accountant', 'Financial Analyst', 'Payroll Specialist'] },
  Operations: { head: 'Vikram Singh', roles: ['IT Support Engineer', 'Office Administrator', 'Procurement Executive'] },
}
// Engineering is the biggest team, as in most product companies.
const DEPARTMENT_WEIGHTS = ['Engineering', 'Engineering', 'Engineering', 'Engineering', 'Design', 'Design', 'Human Resources', 'Sales', 'Sales', 'Sales', 'Finance', 'Operations', 'Operations']
const TYPES = ['Full-time', 'Full-time', 'Full-time', 'Full-time', 'Full-time', 'Full-time', 'Contract', 'Part-time', 'Intern']

const emailOf = (name) => `${name.toLowerCase().replace(/\s+/g, '.')}@${DOMAIN}`
const phone = () => `9${between(1000, 9999)}${between(10000, 99999)}`.replace(/^(\d{5})(\d{5})$/, '$1 $2')

function joiningDate(type) {
  // Interns joined recently; others any time from 2018.
  const start = Date.UTC(type === 'Intern' ? 2026 : 2018, type === 'Intern' ? 5 : 0, 1)
  const end = Date.parse(`${LATEST_JOINING}T00:00:00Z`)
  return new Date(start + rand() * (end - start)).toISOString().slice(0, 10)
}

// Hand-written people in the error file: never generated as well.
const RESERVED = ['Anil Kumar', 'Bhavna Rao', 'Chetan Shetty', 'Deepa Menon', 'Dhruv Jain', 'Esha Ghosh', 'Farhan Qureshi', 'Gaurav Sinha']

// Shared by every call, so no name (or email) appears twice across both files.
const used = new Set([...DEMO_NAMES, ...RESERVED])

function makePeople(count) {
  const leads = {} // department → a generated team lead
  const people = []

  while (people.length < count) {
    const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`
    if (used.has(name)) continue
    used.add(name)

    const department = pick(DEPARTMENT_WEIGHTS)
    const { head, roles } = DEPARTMENTS[department]
    const type = pick(TYPES)
    const isLead = !leads[department] && department !== 'Finance' && type === 'Full-time'

    people.push({
      name,
      email: emailOf(name),
      role: isLead ? `${department === 'Human Resources' ? 'HR' : department} Team Lead` : type === 'Intern' ? `${pick(roles)} Intern` : pick(roles),
      department,
      // Leads report to the department head; about half the rest to their lead.
      manager: isLead || !leads[department] || rand() < 0.5 ? head : leads[department],
      joiningDate: joiningDate(type),
      phone: rand() < 0.85 ? phone() : '',
      employmentType: type,
    })
    if (isLead) leads[department] = name
  }
  // Oldest first, like an HR register.
  return people.sort((a, b) => a.joiningDate.localeCompare(b.joiningDate))
}

const HEADINGS = ['name', 'email', 'role', 'department', 'joiningDate', 'phone', 'employmentType', 'manager']
const cell = (value) => (/[",\r\n]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value))
const toCsv = (rows) => `${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
const rowOf = (person) => HEADINGS.map((key) => person[key] ?? '')

// ---------- employees-sample.csv ----------
const people = makePeople(50)

// ---------- employees-with-errors.csv ----------
// Each mistake is described in samples/README.md (same order).
const [a, b, c] = makePeople(3) // three more valid people, not in the main sample
const broken = [
  a, // line 2: fine
  { ...b, email: '' }, // line 3: email missing
  { name: 'Anil Kumar', email: `anil.kumar@`, role: 'Accountant', department: 'Finance', joiningDate: '2023-04-10', employmentType: 'Full-time', manager: 'Meera Pillai' }, // line 4: bad email
  { name: 'Bhavna Rao', email: emailOf('Bhavna Rao'), role: 'Backend Engineer', department: 'Enginering', joiningDate: '2022-08-01', employmentType: 'Full-time', manager: 'Arjun Mehta' }, // line 5: department typo
  { name: 'Chetan Shetty', email: emailOf('Chetan Shetty'), role: 'Product Designer', department: 'Design', joiningDate: '2030-01-15', employmentType: 'Full-time', manager: 'Kavya Iyer' }, // line 6: joins in the future
  { name: 'Deepa Menon', email: emailOf('Deepa Menon'), role: 'HR Generalist', department: 'Human Resources', joiningDate: '31/02/2024', employmentType: 'Full-time', manager: 'Neha Kapoor' }, // line 7: no 31 February
  { name: 'Dhruv Jain', email: a.email, role: 'QA Engineer', department: 'Engineering', joiningDate: '2024-02-12', employmentType: 'Full-time', manager: 'Arjun Mehta' }, // line 8: same email as line 2
  { name: 'Esha Ghosh', email: emailOf('Esha Ghosh'), role: 'Sales Development Rep', department: 'Sales', joiningDate: '2025-06-02', employmentType: 'Freelance', manager: 'Rohan Das' }, // line 9: unknown employment type
  { name: 'Farhan Qureshi', email: emailOf('Farhan Qureshi'), role: 'IT Support Engineer', department: 'Operations', joiningDate: '2021-11-22', phone: 'call reception', employmentType: 'Contract', manager: 'Vikram Singh' }, // line 10: phone isn't a number
  { name: 'Neha K', email: emailOf('Neha Kapoor'), role: 'HR Manager', department: 'Human Resources', joiningDate: '2022-01-03', employmentType: 'Full-time', manager: '' }, // line 11: email already in the demo company
  { ...c, manager: 'Someone Who Left' }, // line 12: warning only, unknown manager
  { name: '', email: emailOf('Gaurav Sinha'), role: '', department: 'Sales', joiningDate: '2024-05-06', employmentType: 'Full-time', manager: 'Rohan Das' }, // line 13: name and role missing
]

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(join(OUT_DIR, 'employees-sample.csv'), toCsv([HEADINGS, ...people.map(rowOf)]))
writeFileSync(join(OUT_DIR, 'employees-with-errors.csv'), toCsv([HEADINGS, ...broken.map(rowOf)]))

console.log(`Wrote ${people.length} people to samples/employees-sample.csv`)
console.log(`Wrote ${broken.length} rows (10 with errors, 1 warning) to samples/employees-with-errors.csv`)
