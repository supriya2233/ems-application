import mongoose from 'mongoose'

const payrollSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },

    employeeName: {
      type: String,
      required: true,
      trim: true,
    },

    department: {
      type: String,
      required: true,
      trim: true,
    },

    month: {
      type: String,
      required: true,
      trim: true,
    },

    basic: {
      type: Number,
      required: true,
      min: 0,
    },

    allowances: {
      type: Number,
      default: 0,
      min: 0,
    },

    deductions: {
      type: Number,
      default: 0,
      min: 0,
    },

    net: {
      type: Number,
      required: true,
      min: 0,
    },

    status: {
      type: String,
      enum: [
        'Processed',
        'Pending',
        'Draft',
      ],
      default: 'Draft',
    },

    // "Final settlement" = the last, pro-rated pay of someone leaving
    type: {
      type: String,
      enum: ['Regular', 'Final settlement'],
      default: 'Regular',
    },

    // How the net was worked out (services/payrollRules.js).
    // Empty for records typed in by hand.
    breakdown: {
      workingDays: Number,
      employedDays: Number,
      notEmployedDays: Number,
      unpaidDays: Number,
      absentDays: Number,
      payableDays: Number,
      dayRate: Number,
      lossOfPay: Number,
      otherDeductions: Number,
      // Company deductions (Settings), e.g. [{ name: 'Provident Fund', amount: 1800 }]
      statutory: {
        type: [{ name: String, amount: Number, _id: false }],
        default: undefined,
      },
      statutoryTotal: Number,
    },
  },
  {
    timestamps: true,
  },
)

// One payslip per person per month. The database enforces it, so two
// "Generate" clicks (or Generate racing a final settlement) cannot
// both insert a record.
payrollSchema.index({ employeeId: 1, month: 1 }, { unique: true })
payrollSchema.index({ month: 1, status: 1 })
payrollSchema.index({ createdAt: -1 })

const Payroll = mongoose.model(
  'Payroll',
  payrollSchema,
)

export default Payroll