import mongoose from 'mongoose'

import { ROLES } from '../services/authRules.js'

/*
 * A login. Separate from Employee: not every employee needs a login,
 * and an admin account doesn't have to be an employee record.
 * An employee's login is linked by `employeeId` (EMP007), which is
 * how "my leave", "my payslips" and "my tasks" are found.
 */
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    role: { type: String, enum: ROLES, required: true },

    // Required for the employee role; optional for admins and managers.
    employeeId: { type: String, trim: true, default: undefined },

    // scrypt hash (services/authRules.js). Never sent to a browser.
    passwordHash: { type: String, required: true, select: false },

    active: { type: Boolean, default: true },

    // Notifications by email (when the server has SMTP set up).
    emailNotifications: { type: Boolean, default: true },

    // Raised on password change or deactivation: every session
    // issued before stops working at once.
    tokenVersion: { type: Number, default: 0 },

    lastLoginAt: { type: Date },
  },
  { timestamps: true },
)

// One login per employee (unset employeeId is allowed many times).
userSchema.index(
  { employeeId: 1 },
  { unique: true, partialFilterExpression: { employeeId: { $type: 'string' } } },
)

const User = mongoose.model('User', userSchema)

export default User
