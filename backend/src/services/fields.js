/*
 * Which fields a browser may set, per record type. Everything else
 * in a request body is dropped before it reaches the database:
 *   - IDs (EMP004), copies of names, history and computed fields
 *     are the server's job
 *   - statuses that follow from a workflow (an employee becomes
 *     Active by finishing onboarding, a leave is Approved through
 *     /approve) can't be typed in
 *   - MongoDB operators ("$set", "$unset") can't sneak in, because
 *     only these plain names are copied.
 *
 *   const body = pickFields(req.body, WRITABLE.tasks)
 *
 * Pure, tested in test/fields.test.js.
 */

export const WRITABLE = {
  // status: from onboarding, leave and offboarding / archive, never typed
  employees: ['name', 'initials', 'role', 'department', 'email', 'phone', 'address', 'emergencyContact', 'joiningDate', 'employmentType', 'manager'],
  departments: ['name', 'code', 'description', 'manager', 'color', 'active'],
  tasks: ['title', 'description', 'assigneeId', 'priority', 'status', 'dueDate'],
  attendance: ['employeeId', 'date', 'status', 'checkIn', 'checkOut', 'hours'],
  // status and decisionNote: only through approve / reject / cancel
  leave: ['employeeId', 'type', 'from', 'to', 'reason'],
  // Amounts come from the salary history (Generate / Recalculate); only the status moves by hand.
  payroll: ['status'],
  recruitment: ['candidateName', 'email', 'phone', 'position', 'department', 'experience', 'source', 'appliedDate', 'status', 'notes'],
  onboarding: ['employeeId', 'joiningDate', 'onboardingType', 'documents', 'orientation', 'equipment', 'systemAccess', 'notes', 'stepDueDates'],
  performance: ['employeeId', 'reviewPeriod', 'reviewDate', 'reviewer', 'rating', 'status', 'strengths', 'improvements', 'goals', 'comments'],
  documents: ['employeeId', 'documentName', 'documentType', 'issueDate', 'expiryDate', 'status', 'fileName', 'fileUrl', 'notes'],
  assets: ['assetName', 'category', 'employeeId', 'assignedDate', 'status', 'condition', 'serialNumber', 'purchaseDate', 'value', 'notes'],
}

// What an employee may change on a task assigned to them.
export const OWN_TASK_FIELDS = ['status']

/*
 * A new object with only `allowed` keys that are present in `input`.
 * Nested objects are kept as they are (e.g. stepDueDates); a value
 * that is an object with "$" keys is refused outright.
 */
export function pickFields(input, allowed) {
  const body = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return body

  for (const field of allowed) {
    if (!Object.hasOwn(input, field) || input[field] === undefined) continue
    if (hasOperator(input[field])) continue
    body[field] = input[field]
  }

  return body
}

function hasOperator(value) {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(hasOperator)
  return Object.keys(value).some((key) => key.startsWith('$') || hasOperator(value[key]))
}
