import Payroll from '../models/Payroll.js'
import { findPage } from '../services/pagination.js'
import { AppError } from '../middleware/errorHandler.js'
import { getLink, linkEmployee } from '../services/employeeLink.js'
import { publishChange } from '../services/activity.js'
import { generatePayroll, getPayrollMonths, previewPayroll, recalculatePayroll } from '../services/payrollService.js'

export const getPayroll = async (req, res) => {
  const {
    month,
    employeeId,
    department,
    status,
  } = req.query

  const filter = {}

  if (month) {
    filter.month = month
  }

  if (employeeId) {
    filter.employeeId = employeeId
  }

  if (department) {
    filter.department = department
  }

  if (status) {
    filter.status = status
  }

  res.json({
    success: true,
    ...(await findPage(Payroll, filter, { createdAt: -1 }, req.query)),
  })
}


export const getPayrollSummary = async (
  req,
  res,
) => {
  const { month } = req.query

  const filter = {}

  if (month) {
    filter.month = month
  }

  const payroll = await Payroll.find(
    filter,
  )

  const totalPayroll =
    payroll.reduce(
      (sum, item) =>
        sum + Number(item.net || 0),
      0,
    )

  const grossSalary =
    payroll.reduce(
      (sum, item) =>
        sum +
        Number(item.basic || 0) +
        Number(item.allowances || 0),
      0,
    )

  const deductions =
    payroll.reduce(
      (sum, item) =>
        sum +
        Number(item.deductions || 0),
      0,
    )

  const netPayroll = totalPayroll

  res.json({
    success: true,
    data: {
      totalPayroll,
      grossSalary,
      deductions,
      netPayroll,
    },
  })
}


export const createPayroll = async (req, res) => {
  const { employeeId, month, basic, allowances, deductions, status } = req.body

  const body = { employeeId, month, basic, allowances, deductions, status }
  await linkEmployee(body, getLink(Payroll))

  body.net = calculateNet(body)

  const payroll = await Payroll.create(body)
  publishChange('payroll', 'created', null, payroll)

  res.status(201).json({
    success: true,
    message: 'Payroll record created successfully',
    data: payroll,
  })
}

// net = basic + allowances - deductions (never trusted from the browser)
export const calculateNet = ({ basic, allowances, deductions }) =>
  Number(basic || 0) + Number(allowances || 0) - Number(deductions || 0)

export const updatePayroll = async (req, res) => {
  const body = { ...req.body }
  delete body.net
  delete body.breakdown // worked out by the server (Generate / Recalculate)
  await linkEmployee(body, getLink(Payroll), { isUpdate: true })

  const before = await Payroll.findById(req.params.id).lean()

  if (!before) {
    throw new AppError(404, 'Payroll record not found')
  }
  if (before.status === 'Processed') {
    throw new AppError(409, 'This payroll is already processed, so it can’t change')
  }

  // Filter on the status too, so a record processed between the read
  // above and this write is not edited.
  const payroll = await Payroll.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: 'Processed' } },
    body,
    { returnDocument: 'after', runValidators: true },
  )

  if (!payroll) {
    throw new AppError(409, 'This payroll is already processed, so it can’t change')
  }

  payroll.net = calculateNet(payroll)
  await payroll.save()

  publishChange('payroll', 'updated', before, payroll)

  res.json({
    success: true,
    message: 'Payroll record updated successfully',
    data: payroll,
  })
}

export const deletePayroll = async (
  req,
  res,
) => {
  const existing = await Payroll.findById(req.params.id).lean()

  if (!existing) {
    throw new AppError(404, 'Payroll record not found')
  }
  if (existing.status === 'Processed') {
    throw new AppError(409, 'Processed payroll is part of the pay history and can’t be deleted')
  }

  const payroll = await Payroll.findOneAndDelete({ _id: req.params.id, status: { $ne: 'Processed' } })

  if (!payroll) {
    throw new AppError(409, 'Processed payroll is part of the pay history and can’t be deleted')
  }

  publishChange('payroll', 'deleted', payroll, null)

  res.json({
    success: true,
    message:
      'Payroll record deleted successfully',
  })
}

/* GET /api/payroll/months → ["December 2026", "November 2026", …] */
export const getPayrollMonthsHandler = async (req, res) => {
  res.json({ success: true, data: await getPayrollMonths() })
}

/*
 * POST /api/payroll/generate { month, preview, salaries }
 *   preview: true → the calculation for everyone, nothing saved
 *   otherwise     → Draft records for everyone who is ready
 */
export const generatePayrollHandler = async (req, res) => {
  const { month, preview = false, salaries = {} } = req.body || {}

  if (preview) {
    res.json({ success: true, data: await previewPayroll(month, { salaries }) })
    return
  }

  const result = await generatePayroll(month, { salaries })
  res.status(201).json({
    success: true,
    message: `Generated ${result.created.length} payroll record(s) for ${result.month}`,
    data: result,
  })
}

/* POST /api/payroll/:id/recalculate */
export const recalculatePayrollHandler = async (req, res) => {
  res.json({ success: true, message: 'Payroll recalculated', data: await recalculatePayroll(req.params.id) })
}
