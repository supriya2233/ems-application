import Asset from '../models/Asset.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { escapeRegex } from '../services/activityQuery.js'
import { assignId } from '../services/idService.js'
import { getLink, linkEmployee } from '../services/employeeLink.js'
import { publishChange } from '../services/activity.js'
import { assignAsset, recordAssignmentChange, returnAsset } from '../services/assetService.js'

export const getAssets = async (req, res) => {
  const { status, category, search } = req.query

  const filter = {}

  if (status) {
    filter.status = status
  }

  if (category) {
    filter.category = category
  }

  // Only plain strings; "?search[$ne]=x" would arrive as an object.
  if (typeof search === 'string' && search.trim()) {
    // Escaped, so "C++" or ".*" match literally instead of being a pattern.
    const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), 'i')
    filter.$or = ['assetId', 'assetName', 'employeeId', 'employeeName', 'serialNumber'].map((field) => ({
      [field]: pattern,
    }))
  }

  res.json({
    success: true,
    ...(await findPage(Asset, filter, { createdAt: -1 }, req.query)),
  })
}

export const getAssetById = async (req, res) => {
  const asset = await Asset.findById(req.params.id)

  if (!asset) {
    return res.status(404).json({
      success: false,
      message: 'Asset not found',
    })
  }

  res.json({
    success: true,
    data: asset,
  })
}

export const createAsset = async (req, res) => {
  const body = { ...req.body }
  await linkEmployee(body, getLink(Asset))
  await assignId('assets', Asset, body)

  delete body.history // kept by the server

  const asset = await Asset.create(body)
  await recordAssignmentChange(null, asset.toObject())
  publishChange('assets', 'created', null, asset)

  res.status(201).json({
    success: true,
    message: 'Asset created successfully',
    data: asset,
  })
}

export const updateAsset = async (req, res) => {
  const body = { ...req.body }
  delete body.assetId // IDs never change after creation
  delete body.history // kept by the server
  await linkEmployee(body, getLink(Asset), { isUpdate: true })

  const before = await Asset.findById(req.params.id).lean()

  const asset = await Asset.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  if (!asset) {
    throw new AppError(404, 'Asset not found')
  }

  // Changing the holder in the edit form is recorded in the history too.
  await recordAssignmentChange(before, asset.toObject())
  publishChange('assets', 'updated', before, asset)

  res.json({
    success: true,
    message: 'Asset updated successfully',
    data: asset,
  })
}

export const deleteAsset = async (req, res) => {
  const asset = await Asset.findByIdAndDelete(req.params.id)

  if (!asset) {
    return res.status(404).json({
      success: false,
      message: 'Asset not found',
    })
  }

  publishChange('assets', 'deleted', asset, null)

  res.json({
    success: true,
    message: 'Asset deleted successfully',
  })
}


// POST /api/assets/:id/assign   { employeeId, date?, condition?, note? }
export const assignAssetHandler = async (req, res) => {
  const data = await assignAsset(req.params.id, req.body)
  res.json({ success: true, message: `Assigned to ${data.employeeName}`, data })
}

// POST /api/assets/:id/return   { date?, condition?, note? }
export const returnAssetHandler = async (req, res) => {
  const data = await returnAsset(req.params.id, req.body)
  res.json({ success: true, message: 'Asset returned', data })
}
