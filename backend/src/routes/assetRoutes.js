import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getAssets,
  getAssetById,
  createAsset,
  updateAsset,
  deleteAsset,
  assignAssetHandler,
  returnAssetHandler,
} from '../controllers/assetController.js'

const router = express.Router()

router.get('/', allow('assets.read'), getAssets)

router.get('/:id', allow('assets.read'), getAssetById)

router.post('/', allow('assets.write'), createAsset)

router.put('/:id', allow('assets.write'), updateAsset)

router.delete('/:id', allow('assets.write'), deleteAsset)
router.post('/:id/assign', allow('assets.write'), assignAssetHandler)
router.post('/:id/return', allow('assets.write'), returnAssetHandler)

export default router