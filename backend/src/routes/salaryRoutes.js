import express from 'express'

import { allow, allowSelfOr } from '../middleware/auth.js'
import { getSalaries, postSalary, removeSalary } from '../controllers/salaryController.js'

// Pay is payroll data: admins see and change it; an employee sees only their own.
const router = express.Router()

router.get('/employee/:employeeId', allowSelfOr('payroll.read'), getSalaries)
router.post('/', allow('payroll.write'), postSalary)
router.delete('/:id', allow('payroll.write'), removeSalary)

export default router
