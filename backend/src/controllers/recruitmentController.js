import { can } from '../services/permissions.js'
import Recruitment from '../models/Recruitment.js'
import { WRITABLE, pickFields } from '../services/fields.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { assignId } from '../services/idService.js'
import { publishChange } from '../services/activity.js'
import { hireCandidate } from '../services/hiringService.js'

export const getRecruitments = async (
  req,
  res,
) => {
  const {
    status,
    department,
    position,
  } = req.query

  const filter = {}

  if (status) {
    filter.status = status
  }

  if (department) {
    filter.department = department
  }

  if (position) {
    filter.position = position
  }

  res.json({
    success: true,
    ...(await findPage(Recruitment, filter, { createdAt: -1 }, req.query)),
  })
}


export const getRecruitment = async (
  req,
  res,
) => {
  const recruitment =
    await Recruitment.findById(
      req.params.id,
    )

  if (!recruitment) {
    return res.status(404).json({
      success: false,
      message:
        'Recruitment record not found',
    })
  }

  res.json({
    success: true,
    data: recruitment,
  })
}


export const createRecruitment = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.recruitment)
  await assignId('recruitment', Recruitment, body)

  if (body.status === 'Hired') {
    throw new AppError(400, 'Add the candidate first, then use Hire to create their employee record')
  }

  const recruitment = await Recruitment.create(body)
  publishChange('recruitment', 'created', null, recruitment)

  res.status(201).json({
    success: true,
    message: 'Candidate created successfully',
    data: recruitment,
  })
}

export const updateRecruitment = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.recruitment)

  const before = await Recruitment.findById(req.params.id).lean()

  if (!before) {
    throw new AppError(404, 'Candidate not found')
  }

  // "Hired" needs an employee record, so it only comes from Hire.
  if (body.status === 'Hired' && before.status !== 'Hired') {
    throw new AppError(400, 'Use the Hire button on a selected candidate to hire them')
  }

  const recruitment = await Recruitment.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  if (!recruitment) {
    throw new AppError(404, 'Candidate not found')
  }

  publishChange('recruitment', 'updated', before, recruitment)

  res.json({
    success: true,
    message: 'Candidate updated successfully',
    data: recruitment,
  })
}

export const deleteRecruitment = async (
  req,
  res,
) => {
  const recruitment =
    await Recruitment.findByIdAndDelete(
      req.params.id,
    )

  if (!recruitment) {
    return res.status(404).json({
      success: false,
      message:
        'Recruitment record not found',
    })
  }

  publishChange('recruitment', 'deleted', recruitment, null)

  res.json({
    success: true,
    message:
      'Recruitment record deleted successfully',
  })
}


/*
 * POST /api/recruitment/:id/hire
 * { role, department, joiningDate, employmentType, email, phone?, manager?,
 *   salary?: { basic, allowances, deductions } }
 * → { employee, onboarding, candidate }
 * Starting pay is only taken from someone allowed to set pay.
 */
export const hireCandidateHandler = async (req, res) => {
  const { salary, ...rest } = req.body ?? {}
  const input = { ...rest, actor: req.user?.name, ...(can(req.user, 'payroll.write') && salary && { salary }) }
  const data = await hireCandidate(req.params.id, input)

  res.status(201).json({
    success: true,
    message: `${data.employee.name} was hired as ${data.employee.employeeId}`,
    data,
  })
}
