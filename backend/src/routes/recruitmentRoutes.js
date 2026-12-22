import express from 'express'
import { allow } from '../middleware/auth.js'

import {
  getRecruitments,
  getRecruitment,
  createRecruitment,
  updateRecruitment,
  deleteRecruitment,
  hireCandidateHandler,
} from '../controllers/recruitmentController.js'

const router = express.Router()

router.get(
  '/',
  allow('recruitment.read'),
  getRecruitments,
)

router.get(
  '/:id',
  allow('recruitment.read'),
  getRecruitment,
)

router.post(
  '/',
  allow('recruitment.write'),
  createRecruitment,
)

router.put(
  '/:id',
  allow('recruitment.write'),
  updateRecruitment,
)

router.delete(
  '/:id',
  allow('recruitment.write'),
  deleteRecruitment,
)

router.post('/:id/hire', allow('recruitment.write'), hireCandidateHandler)

export default router