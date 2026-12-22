import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getOnboardingRecords,
  getOnboardingById,
  createOnboarding,
  updateOnboarding,
  deleteOnboarding,
  updateOnboardingStep,
} from '../controllers/onboardingController.js'

const router = express.Router()

router.get('/', allow('onboarding.read'), getOnboardingRecords)

router.get('/:id', allow('onboarding.read'), getOnboardingById)

router.post('/', allow('onboarding.write'), createOnboarding)

router.put('/:id', allow('onboarding.write'), updateOnboarding)

router.delete('/:id', allow('onboarding.write'), deleteOnboarding)
router.patch('/:id/steps/:step', allow('onboarding.write'), updateOnboardingStep)

export default router