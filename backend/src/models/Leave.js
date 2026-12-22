import mongoose from 'mongoose'

const leaveSchema = new mongoose.Schema(
  {
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },

    employee: {
      type: String,
      required: true,
      trim: true,
    },

    department: {
      type: String,
      required: true,
      trim: true,
    },

    type: {
      type: String,
      enum: [
        'Annual',
        'Casual',
        'Medical',
        'Other',
        'Unpaid', // no allowance; payroll deducts it (Phase 6)
      ],
      required: true,
    },

    from: {
      type: Date,
      required: true,
    },

    to: {
      type: Date,
      required: true,
    },

    days: {
      type: Number,
      required: true,
      min: 1,
      // Working days, always counted by the server (services/leaveService.js)
    },

    reason: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: [
        'Pending',
        'Approved',
        'Rejected',
        'Cancelled', // approved leave that was called off
      ],
      default: 'Pending',
    },

    // Working days beyond the balance that were approved as unpaid
    // (Settings → "over the balance" = unpaid). YYYY-MM-DD, set on approval.
    unpaidDates: {
      type: [String],
      default: [],
    },

    // Two-step approval (Settings → Leave approval): the manager's
    // "yes", before an admin's final one. Cleared when the dates change.
    managerApproval: {
      by: { type: String, trim: true },
      byEmployeeId: { type: String, trim: true },
      at: { type: Date },
    },

    // Why it was rejected / cancelled (from the Approvals inbox).
    decisionNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  {
    timestamps: true,
  },
)

leaveSchema.index({
  employeeId: 1,
  from: 1,
  to: 1,
})

// Leave in a date range for everyone (Leave page by year, Calendar by month).
leaveSchema.index({ from: 1, to: 1 })

const Leave =
  mongoose.model(
    'Leave',
    leaveSchema,
  )

export default Leave