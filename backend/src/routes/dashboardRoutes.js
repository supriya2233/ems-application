import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getDashboard,
} from '../controllers/dashboardController.js'

const router = express.Router()

router.get('/', allow('dashboard.read'), getDashboard)

export default router