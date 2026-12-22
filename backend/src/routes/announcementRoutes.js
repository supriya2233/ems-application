import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncements,
  updateAnnouncement,
} from '../controllers/announcementController.js'

const router = express.Router()

router.get('/', allow('announcements.read'), getAnnouncements)
router.post('/', allow('announcements.write'), createAnnouncement)
router.put('/:id', allow('announcements.write'), updateAnnouncement)
router.delete('/:id', allow('announcements.write'), deleteAnnouncement)

export default router
