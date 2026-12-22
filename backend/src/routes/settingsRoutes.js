import express from 'express'
import { allow } from '../middleware/auth.js'
import { getSettingsHandler, updateSettingsHandler } from '../controllers/settingsController.js'

const router = express.Router()

router.get('/', allow('settings.read'), getSettingsHandler)
router.put('/', allow('settings.write'), updateSettingsHandler)

export default router
