import express from 'express'
import { allow } from '../middleware/auth.js'
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../controllers/notificationController.js'

const router = express.Router()

router.get('/', allow('notifications.read'), getNotifications)
// "read-all" must come before "/:id/..." style routes that could match it.
router.patch('/read-all', allow('notifications.read'), markAllNotificationsRead)
router.patch('/:id/read', allow('notifications.read'), markNotificationRead)

export default router
