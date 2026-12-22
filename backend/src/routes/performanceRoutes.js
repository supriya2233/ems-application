import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getPerformanceRecords,
  getPerformanceById,
  createPerformance,
  updatePerformance,
  deletePerformance,
} from '../controllers/performanceController.js'

const router = express.Router()

router.get('/', allow('performance.read'), getPerformanceRecords)

router.get('/:id', allow('performance.read'), getPerformanceById)

router.post('/', allow('performance.write'), createPerformance)

router.put('/:id', allow('performance.write'), updatePerformance)

router.delete('/:id', allow('performance.delete'), deletePerformance)

export default router