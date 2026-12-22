import express from 'express'
import { allow } from '../middleware/auth.js'
import { getActivity, getActivityModules } from '../controllers/activityController.js'

const router = express.Router()

router.get('/', allow('activity.read'), getActivity)
router.get('/modules', allow('activity.read'), getActivityModules)

export default router
