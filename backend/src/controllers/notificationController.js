import Notification from '../models/Notification.js'
import { AppError } from '../middleware/errorHandler.js'
import { broadcast } from '../services/liveStream.js'
import { ACTIVITY_MODULES } from '../services/describe.js'
import { hiddenModules } from '../services/permissions.js'
import { escapeRegex } from '../services/activityQuery.js'

/*
 * Notifications are one shared HR inbox (admins and managers): what
 * one person marks as read is read for everyone. A manager doesn't
 * see the payroll ones (types like "payroll.generated").
 */
function visibleFilter(user, filter = {}) {
  const hidden = hiddenModules(user, ACTIVITY_MODULES)
  if (hidden.length === 0) return filter
  const pattern = new RegExp(`^(${hidden.map(escapeRegex).join('|')})\\.`)
  return { ...filter, type: { $not: pattern } }
}

const unreadCount = (user) => Notification.countDocuments(visibleFilter(user, { read: false }))

// GET /api/notifications?unread=true&limit=50
export const getNotifications = async (req, res) => {
  const filter = visibleFilter(req.user, req.query.unread === 'true' ? { read: false } : {})
  const limit = Math.min(Number(req.query.limit) || 50, 200)

  const [data, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit),
    unreadCount(req.user),
  ])

  res.json({ success: true, count: data.length, unreadCount: unread, data })
}

// PATCH /api/notifications/:id/read
export const markNotificationRead = async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    visibleFilter(req.user, { _id: req.params.id }),
    { read: true },
    { returnDocument: 'after' },
  )

  if (!notification) {
    throw new AppError(404, 'Notification not found')
  }

  const unread = await unreadCount(req.user)
  // Other open tabs reload their bell (each counts what its user sees).
  broadcast('notifications-read', {})

  res.json({ success: true, unreadCount: unread, data: notification })
}

// PATCH /api/notifications/read-all (everything this user can see)
export const markAllNotificationsRead = async (req, res) => {
  const result = await Notification.updateMany(visibleFilter(req.user, { read: false }), { read: true })

  broadcast('notifications-read', {})

  res.json({ success: true, updated: result.modifiedCount, unreadCount: await unreadCount(req.user) })
}
