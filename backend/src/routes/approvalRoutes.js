import express from 'express'
import { allow } from '../middleware/auth.js'
import { getApprovals } from '../controllers/approvalController.js'

const router = express.Router()

router.get('/', allow('approvals.read'), getApprovals)

export default router
