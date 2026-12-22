import express from 'express'
import { allow, allowSelfOr } from '../middleware/auth.js'

import {
  getLeaves,
  getLeaveById,
  createLeave,
  updateLeave,
  decideLeave,
  deleteLeave,
  previewLeaveHandler,
  getLeaveBalances,
  getLeaveCoverage,
} from '../controllers/leaveController.js'

const router = express.Router()

// Employees use these for their own leave (the controller narrows
// them to their records); admins and managers for everyone's.
router.get('/', allowSelfOr('leave.read'), getLeaves)
// Fixed paths before "/:id" so they aren't read as an id.
router.post('/preview', allowSelfOr('leave.write'), previewLeaveHandler)
router.get('/balances/:employeeId', allowSelfOr('leave.read'), getLeaveBalances)
router.get('/:id/coverage', allow('leave.decide'), getLeaveCoverage)
router.get('/:id', allowSelfOr('leave.read'), getLeaveById)
router.post('/', allowSelfOr('leave.write'), createLeave)
router.put('/:id', allow('leave.write'), updateLeave)

// Decisions have their own endpoints (rules: leaveRules.decisionProblem).
router.post('/:id/approve', allow('leave.decide'), decideLeave('approve'))
router.post('/:id/reject', allow('leave.decide'), decideLeave('reject'))
router.post('/:id/cancel', allowSelfOr('leave.decide'), decideLeave('cancel'))

router.delete('/:id', allow('leave.delete'), deleteLeave)

export default router
