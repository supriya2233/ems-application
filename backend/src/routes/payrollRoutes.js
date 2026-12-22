import express from 'express'
import { allow, allowSelfOr } from '../middleware/auth.js'
import {
  getPayroll,
  getPayrollSummary,
  updatePayroll,
  deletePayroll,
  getPayrollMonthsHandler,
  generatePayrollHandler,
  recalculatePayrollHandler,
} from '../controllers/payrollController.js'

const router = express.Router()

router.get('/summary', allow('payroll.read'), getPayrollSummary)
router.get('/months', allow('payroll.read'), getPayrollMonthsHandler)
router.post('/generate', allow('payroll.write'), generatePayrollHandler)

router.get('/', allowSelfOr('payroll.read'), getPayroll)
router.put('/:id', allow('payroll.write'), updatePayroll)
router.post('/:id/recalculate', allow('payroll.write'), recalculatePayrollHandler)
router.delete('/:id', allow('payroll.write'), deletePayroll)

export default router
