import express from 'express'
import { allow, allowSelfOr } from '../middleware/auth.js'

import {
  getEmployees,
  getEmployeeById,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  archiveEmployee,
  restoreEmployee,
  getEmployeeOverviewHandler,
  updateContact,
} from '../controllers/employeeController.js'
import { commitImport, previewImport } from '../controllers/employeeImportController.js'

const router = express.Router()

router.get('/', allow('employees.read'), getEmployees)
// CSV import: check first (saves nothing), then save all rows or none.
router.post('/import/preview', allow('employees.write'), previewImport)
router.post('/import', allow('employees.write'), commitImport)
// An employee may open their own overview ("My space").
router.get('/:id/overview', allowSelfOr('employees.read'), getEmployeeOverviewHandler)
router.put('/:id/contact', allowSelfOr('employees.write'), updateContact)

router.get('/:id', allow('employees.read'), getEmployeeById)
router.post('/', allow('employees.write'), createEmployee)
router.put('/:id', allow('employees.write'), updateEmployee)
router.post('/:id/archive', allow('employees.write'), archiveEmployee)
router.post('/:id/restore', allow('employees.write'), restoreEmployee)
router.delete('/:id', allow('employees.write'), deleteEmployee)

export default router
