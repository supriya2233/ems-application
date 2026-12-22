import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  createOffboarding,
  deleteOffboarding,
  getOffboardingById,
  getOffboardings,
  updateOffboardingHandler,
  updateOffboardingItem,
} from '../controllers/offboardingController.js'

const router = express.Router()

router.get('/', allow('offboarding.read'), getOffboardings)
router.get('/:id', allow('offboarding.read'), getOffboardingById)
router.post('/', allow('offboarding.write'), createOffboarding)
router.put('/:id', allow('offboarding.write'), updateOffboardingHandler)
router.patch('/:id/items/:key', allow('offboarding.write'), updateOffboardingItem)
router.delete('/:id', allow('offboarding.write'), deleteOffboarding)

export default router
