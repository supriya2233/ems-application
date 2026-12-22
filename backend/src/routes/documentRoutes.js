import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getDocuments,
  getDocumentById,
  createDocument,
  updateDocument,
  deleteDocument,
} from '../controllers/documentController.js'

const router = express.Router()

router.get('/', allow('documents.read'), getDocuments)

router.get('/:id', allow('documents.read'), getDocumentById)

router.post('/', allow('documents.write'), createDocument)

router.put('/:id', allow('documents.write'), updateDocument)

router.delete('/:id', allow('documents.write'), deleteDocument)

export default router