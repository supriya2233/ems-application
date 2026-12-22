import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
  deleteDepartment,
} from '../controllers/departmentController.js'

const router = express.Router()

router.get('/', allow('departments.read'), getDepartments)
router.get('/:id', allow('departments.read'), getDepartmentById)
router.post('/', allow('departments.write'), createDepartment)
router.put('/:id', allow('departments.write'), updateDepartment)
router.delete('/:id', allow('departments.write'), deleteDepartment)

export default router