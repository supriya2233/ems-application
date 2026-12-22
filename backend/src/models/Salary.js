import mongoose from 'mongoose'

import { SALARY_REASONS } from '../services/salaryRules.js'

/*
 * One salary change: "from effectiveMonth on, this person is paid…".
 * Kept apart from Employee on purpose: managers can read employee
 * records but must never see pay (only payroll.read can).
 * Entries are never edited; see services/salaryRules.js.
 */
const salarySchema = new mongoose.Schema(
  {
    employeeId: { type: String, required: true, trim: true },
    effectiveMonth: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ }, // "2027-01"
    basic: { type: Number, required: true, min: 1 },
    allowances: { type: Number, default: 0, min: 0 },
    deductions: { type: Number, default: 0, min: 0 }, // regular: tax, PF… (not loss of pay)
    reason: { type: String, enum: SALARY_REASONS, required: true },
    note: { type: String, trim: true, default: '' },
    createdBy: { type: String, trim: true, default: 'System' },
  },
  { timestamps: true },
)

salarySchema.index({ employeeId: 1, effectiveMonth: -1, createdAt: -1 })

const Salary = mongoose.model('Salary', salarySchema)

export default Salary
