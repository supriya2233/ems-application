import mongoose from 'mongoose'

const documentSchema = new mongoose.Schema(
  {
    documentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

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

    documentName: {
      type: String,
      required: true,
      trim: true,
    },

    documentType: {
      type: String,
      enum: [
        'Offer Letter',
        'Employment Contract',
        'Identity Proof',
        'Address Proof',
        'Education Certificate',
        'Experience Letter',
        'Payslip',
        'Other',
      ],
      default: 'Other',
    },

    issueDate: {
      type: Date,
    },

    expiryDate: {
      type: Date,
    },

    status: {
      type: String,
      enum: ['Active', 'Expired', 'Pending Verification'],
      default: 'Active',
    },

    fileName: {
      type: String,
      trim: true,
    },

    fileUrl: {
      type: String,
      trim: true,
    },

    notes: {
      type: String,
      trim: true,
    },

    // When the "expires soon" notification was sent (once per expiry date)
    expiryReminderSentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
)

// Indexes for the fields lists are filtered and sorted by.
documentSchema.index({ employeeId: 1 })
documentSchema.index({ status: 1, expiryDate: 1 })
documentSchema.index({ expiryDate: 1 })
documentSchema.index({ createdAt: -1 })

const Document = mongoose.model('Document', documentSchema)

export default Document