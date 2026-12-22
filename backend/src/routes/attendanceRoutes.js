import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getAttendance,
  getAttendanceById,
  createAttendance,
  updateAttendance,
  deleteAttendance,
} from '../controllers/attendanceController.js'

const router = express.Router()

router.get('/', allow('attendance.read'), getAttendance)
router.get('/:id', allow('attendance.read'), getAttendanceById)
router.post('/', allow('attendance.write'), createAttendance)
router.put('/:id', allow('attendance.write'), updateAttendance)
router.delete('/:id', allow('attendance.delete'), deleteAttendance)

export default router