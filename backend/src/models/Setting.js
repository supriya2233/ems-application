import mongoose from 'mongoose'

/*
 * Company-wide settings. There is exactly one document, with the
 * fixed _id "company" (see services/settingsService.js).
 */

const holidaySchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    name: { type: String, required: true, trim: true },
  },
  { _id: false },
)

// Days per year; null means "no limit" (used for Unpaid).
const allowanceField = { type: Number, min: 0, default: null }

const settingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'company' },

    leaveAllowances: {
      Annual: { ...allowanceField, default: 18 },
      Casual: { ...allowanceField, default: 12 },
      Medical: { ...allowanceField, default: 10 },
      Other: { ...allowanceField, default: 5 },
      Unpaid: allowanceField,
    },

    // Leave beyond the balance: admin (only admins approve it),
    // block, or unpaid (the extra days are unpaid). See leaveRules.js.
    overBalancePolicy: {
      type: String,
      enum: ['admin', 'block', 'unpaid'],
      default: 'admin',
    },

    // Who approves leave: any manager, only the person's own managers,
    // or their manager and then an admin. See approvalChain.js.
    leaveApprovalMode: {
      type: String,
      enum: ['any', 'manager', 'two-step'],
      default: 'any',
    },

    // Money: how amounts are written (services/money.js). Never converts.
    currency: { type: String, default: 'INR' },
    numberLocale: { type: String, default: 'en-IN' },

    // Company-wide payroll deductions (services/payrollRules.js → companyDeductions)
    deductionRules: {
      type: [
        {
          name: { type: String, required: true, trim: true, maxlength: 60 },
          kind: { type: String, enum: ['percent', 'fixed'], required: true },
          value: { type: Number, required: true, min: 0 },
          base: { type: String, enum: ['basic', 'gross', null], default: null },
          cap: { type: Number, default: null },
          enabled: { type: Boolean, default: true },
          _id: false,
        },
      ],
      default: [],
    },

    // 0 = Sunday … 6 = Saturday
    workingDays: {
      type: [{ type: Number, min: 0, max: 6 }],
      default: [1, 2, 3, 4, 5],
    },

    holidays: {
      type: [holidaySchema],
      default: [],
    },
  },
  { timestamps: true, versionKey: false },
)

const Setting = mongoose.model('Setting', settingSchema)

export default Setting
