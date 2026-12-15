import mongoose from 'mongoose'

/*
 * Something a person should look at: a leave request waiting for
 * approval, a new hire, a completed task, ...
 */
const notificationSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, default: '' },
    tone: { type: String, enum: ['info', 'success', 'warning'], default: 'info' },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false },
)

// Indexes for the fields lists are filtered and sorted by.
notificationSchema.index({ read: 1, createdAt: -1 })
notificationSchema.index({ createdAt: -1 })

const Notification = mongoose.model('Notification', notificationSchema)

export default Notification
