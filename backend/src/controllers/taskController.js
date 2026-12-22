import Task from '../models/Task.js'
import { OWN_TASK_FIELDS, WRITABLE, pickFields } from '../services/fields.js'
import { can, forbidden, ownEmployeeId } from '../services/permissions.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { assignId } from '../services/idService.js'
import { getLink, linkEmployee } from '../services/employeeLink.js'
import { publishChange } from '../services/activity.js'

// Employees see only the tasks assigned to them.
export const getTasks = async (req, res) => {
  const own = ownEmployeeId(req.user, 'tasks.read')
  res.status(200).json({
    success: true,
    ...(await findPage(Task, own ? { assigneeId: own } : {}, { createdAt: -1 }, req.query)),
  })
}

export const getTaskById = async (req, res) => {
  const own = ownEmployeeId(req.user, 'tasks.read')
  const task = await Task.findOne({ _id: req.params.id, ...(own && { assigneeId: own }) })

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found',
    })
  }

  res.status(200).json({
    success: true,
    data: task,
  })
}

export const createTask = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.tasks)
  await linkEmployee(body, getLink(Task))
  await assignId('tasks', Task, body)

  const task = await Task.create(body)
  publishChange('tasks', 'created', null, task)

  res.status(201).json({
    success: true,
    message: 'Task created successfully',
    data: task,
  })
}

// Admins and managers edit any task; an employee may only move a
// task assigned to them to another status.
export const updateTask = async (req, res) => {
  const fullAccess = can(req.user, 'tasks.write')
  const body = pickFields(req.body, fullAccess ? WRITABLE.tasks : OWN_TASK_FIELDS)
  await linkEmployee(body, getLink(Task), { isUpdate: true })

  const before = await Task.findById(req.params.id).lean()

  if (!before) {
    throw new AppError(404, 'Task not found')
  }
  if (!fullAccess && before.assigneeId !== req.user.employeeId) {
    throw forbidden(req.user)
  }

  const task = await Task.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  if (!task) {
    throw new AppError(404, 'Task not found')
  }

  publishChange('tasks', 'updated', before, task)

  res.json({
    success: true,
    message: 'Task updated successfully',
    data: task,
  })
}

export const deleteTask = async (req, res) => {
  const task = await Task.findByIdAndDelete(req.params.id)

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found',
    })
  }

  publishChange('tasks', 'deleted', task, null)

  res.status(200).json({
    success: true,
    message: 'Task deleted successfully',
  })
}
