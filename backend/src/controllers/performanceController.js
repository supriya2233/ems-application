import Performance from '../models/Performance.js'
import { WRITABLE, pickFields } from '../services/fields.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { assignId } from '../services/idService.js'
import { getLink, linkEmployee } from '../services/employeeLink.js'
import { publishChange } from '../services/activity.js'

export const getPerformanceRecords = async (req, res) => {
  res.json({
    success: true,
    ...(await findPage(Performance, {}, { createdAt: -1 }, req.query)),
  })
}

export const getPerformanceById = async (req, res) => {
  const record = await Performance.findById(req.params.id)

  if (!record) {
    return res.status(404).json({
      success: false,
      message: 'Performance record not found',
    })
  }

  res.json({
    success: true,
    data: record,
  })
}

export const createPerformance = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.performance)
  await linkEmployee(body, getLink(Performance))
  await assignId('performance', Performance, body)

  const record = await Performance.create(body)
  publishChange('performance', 'created', null, record)

  res.status(201).json({
    success: true,
    message: 'Performance review created successfully',
    data: record,
  })
}

export const updatePerformance = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.performance)
  await linkEmployee(body, getLink(Performance), { isUpdate: true })

  const before = await Performance.findById(req.params.id).lean()

  const record = await Performance.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  if (!record) {
    throw new AppError(404, 'Performance review not found')
  }

  publishChange('performance', 'updated', before, record)

  res.json({
    success: true,
    message: 'Performance review updated successfully',
    data: record,
  })
}

export const deletePerformance = async (req, res) => {
  const record = await Performance.findByIdAndDelete(
    req.params.id,
  )

  if (!record) {
    return res.status(404).json({
      success: false,
      message: 'Performance record not found',
    })
  }

  publishChange('performance', 'deleted', record, null)

  res.json({
    success: true,
    message: 'Performance record deleted successfully',
  })
}
