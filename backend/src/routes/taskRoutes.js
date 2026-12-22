import express from 'express'
import { allow, allowSelfOr } from '../middleware/auth.js'

import {
  getTasks,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
} from '../controllers/taskController.js'

const router = express.Router()

router.get('/', allowSelfOr('tasks.read'), getTasks)
router.get('/:id', allowSelfOr('tasks.read'), getTaskById)
router.post('/', allow('tasks.write'), createTask)
router.put('/:id', allowSelfOr('tasks.write'), updateTask)
router.delete('/:id', allow('tasks.delete'), deleteTask)

export default router