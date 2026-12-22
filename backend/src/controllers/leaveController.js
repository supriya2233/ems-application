import Leave from '../models/Leave.js'
import { findPage } from '../services/pagination.js'
import { overlapping, readDayRange } from '../services/listFilters.js'
import { AppError } from '../middleware/errorHandler.js'
import { getLink, linkEmployee } from '../services/employeeLink.js'
import { publishChange } from '../services/activity.js'
import { WRITABLE, pickFields } from '../services/fields.js'
import { can, forbidden, ownEmployeeId } from '../services/permissions.js'
import {
  afterLeaveChange,
  checkApprovalBalance,
  checkChain,
  checkRequestBalance,
  getBalances,
  getCoverage,
  prepareLeave,
  previewLeave,
} from '../services/leaveService.js'
import { inTransaction } from '../services/transactions.js'
import { LEAVE_DECISIONS, decisionProblem, startOfToday } from '../services/leaveRules.js'

/*
 * Admins and managers see and file everyone's leave; an employee
 * sees and files only their own (ownEmployeeId → their EMP id).
 */

// GET /api/leaves?from=2026-01-01&to=2026-12-31  (leave overlapping those days)
export const getLeaves = async (req, res) => {
  const own = ownEmployeeId(req.user, 'leave.read')
  const filter = { ...overlapping(readDayRange(req.query)), ...(own && { employeeId: own }) }
  res.status(200).json({
    success: true,
    ...(await findPage(Leave, filter, { from: 1, createdAt: -1 }, req.query)),
  })
}

export const getLeaveById = async (req, res) => {
  const own = ownEmployeeId(req.user, 'leave.read')
  const leave = await Leave.findOne({ _id: req.params.id, ...(own && { employeeId: own }) })

  if (!leave) {
    throw new AppError(404, 'Leave request not found')
  }

  res.status(200).json({
    success: true,
    data: leave,
  })
}

export const createLeave = async (req, res) => {
  // Always starts as Pending: approving is a separate step
  // (POST /:id/approve), so nobody can file a pre-approved leave.
  const body = pickFields(req.body, WRITABLE.leave)
  const own = ownEmployeeId(req.user, 'leave.write')
  if (own) body.employeeId = own // an employee files for themselves only
  body.status = 'Pending'
  await linkEmployee(body, getLink(Leave))

  // Working days, overlap check (never trusts `days` from the browser)
  await prepareLeave(body)
  await checkRequestBalance(body) // "block" policy: no requests over the balance

  const leave = await Leave.create(body)
  // Announce first, so the activity log reads in the right order
  // ("requested" before "status changed to On Leave").
  publishChange('leave', 'created', null, leave)
  await afterLeaveChange(leave)

  res.status(201).json({
    success: true,
    message: 'Leave request created successfully',
    data: leave,
  })
}

/* PUT /api/leaves/:id: dates, type, reason (admins and managers). */
export const updateLeave = async (req, res) => {
  const body = pickFields(req.body, WRITABLE.leave)
  await linkEmployee(body, getLink(Leave), { isUpdate: true })

  const before = await Leave.findById(req.params.id).lean()

  if (!before) {
    throw new AppError(404, 'Leave request not found')
  }

  // Re-check working days and overlaps when the dates change.
  const datesChanged = ['from', 'to', 'employeeId', 'type'].some((field) => body[field] !== undefined)
  if (datesChanged) {
    await prepareLeave(body, before)

    // A manager approved other dates: the changed request starts over.
    if (before.status === 'Pending' && before.managerApproval?.at) body.managerApproval = null

    // Same balance rules as sending (Pending) or approving (Approved).
    const next = { ...before, ...body }
    if (before.status === 'Approved') {
      const { problem, unpaidDates } = await checkApprovalBalance(next, { isAdmin: req.user.role === 'admin' })
      if (problem) throw new AppError(409, problem)
      body.unpaidDates = unpaidDates
    } else if (before.status === 'Pending') {
      await checkRequestBalance(next, { excludeId: before._id })
    }
  }

  const leave = await Leave.findByIdAndUpdate(
    req.params.id,
    body,
    { returnDocument: 'after', runValidators: true },
  )

  publishChange('leave', 'updated', before, leave)

  // Old attendance entries are removed and, if approved, recreated.
  await afterLeaveChange(leave)
  if (before.employeeId !== leave.employeeId) {
    await afterLeaveChange(before, { deleted: true })
  }

  res.json({
    success: true,
    message: 'Leave request updated successfully',
    data: leave,
  })
}

/*
 * POST /api/leaves/:id/approve
 * POST /api/leaves/:id/reject   { note }
 * POST /api/leaves/:id/cancel
 * The rules are in leaveRules.decisionProblem (tested).
 */
export const decideLeave = (action) => async (req, res) => {
  const before = await Leave.findById(req.params.id).lean()
  const canDecide = can(req.user, 'leave.decide')
  const isOwn = Boolean(req.user.employeeId) && before?.employeeId === req.user.employeeId

  // An employee can't find out whether someone else's request exists.
  if (!before || (!canDecide && !isOwn)) {
    throw new AppError(404, 'Leave request not found')
  }

  const problem = decisionProblem(before, action, { canDecide, isOwn, isAdmin: req.user.role === 'admin' })
  if (problem) throw new AppError(409, problem)

  // Who approves whose leave (Settings → Leave approval). Withdrawing
  // your own pending request needs nobody's approval.
  const withdrawing = isOwn && action === 'cancel' && before.status === 'Pending'
  const chain = canDecide && !withdrawing ? await checkChain(before, action, req.user) : null
  if (chain?.problem) throw new AppError(403, chain.problem)

  // Two-step, first step: the manager's "yes" is recorded; the request
  // stays Pending until an admin's final approval.
  if (action === 'approve' && chain && !chain.final) {
    return approveAsManager(req, res, before, chain)
  }

  const update = { status: LEAVE_DECISIONS[action].to }
  if (action === 'reject') update.decisionNote = String(req.body?.note ?? '').trim().slice(0, 500)

  // Over the balance? The company policy decides (Settings).
  let unpaidCount = 0
  if (action === 'approve') {
    const { problem, unpaidDates } = await checkApprovalBalance(before, { isAdmin: req.user.role === 'admin' })
    if (problem) throw new AppError(409, problem)
    update.unpaidDates = unpaidDates
    unpaidCount = unpaidDates.length
  }

  // The decision and its attendance entries together (services/transactions.js).
  const leave = await inTransaction(async () => {
    // Only if nobody decided in the meantime (same status as read).
    const decided = await Leave.findOneAndUpdate(
      { _id: before._id, status: before.status },
      update,
      { returnDocument: 'after', runValidators: true },
    )
    if (!decided) throw new AppError(409, 'Someone else changed this request just now. Reload and try again.')

    publishChange('leave', 'updated', before, decided)
    await afterLeaveChange(decided)
    return decided
  })

  const verb = { approve: 'approved', reject: 'rejected', cancel: 'cancelled' }[action]
  const unpaidNote = unpaidCount
    ? `. The last ${unpaidCount} day${unpaidCount === 1 ? ' is' : 's are'} unpaid (over the balance).`
    : ''
  res.json({ success: true, message: `Leave request ${verb}${unpaidNote}`, data: leave })
}

async function approveAsManager(req, res, before, chain) {
  // Only "block" can stop it here: an admin gives the final approval,
  // so the "only an admin approves extra days" rule is met then.
  const { problem } = await checkApprovalBalance(before, { isAdmin: true })
  if (problem) throw new AppError(409, problem)

  const decided = await Leave.findOneAndUpdate(
    { _id: before._id, status: 'Pending', 'managerApproval.at': null },
    { managerApproval: { by: chain.approverName, byEmployeeId: req.user.employeeId, at: new Date() } },
    { returnDocument: 'after', runValidators: true },
  )
  if (!decided) throw new AppError(409, 'Someone else changed this request just now. Reload and try again.')

  publishChange('leave', 'updated', before, decided)

  res.json({
    success: true,
    message: `Approved. ${chain.context.employeeName}’s request now needs an admin’s final approval.`,
    data: decided,
  })
}

export const deleteLeave = async (req, res) => {
  const leave = await Leave.findByIdAndDelete(req.params.id)

  if (!leave) {
    throw new AppError(404, 'Leave request not found')
  }

  publishChange('leave', 'deleted', leave, null)
  await afterLeaveChange(leave, { deleted: true })

  res.status(200).json({
    success: true,
    message: 'Leave request deleted successfully',
  })
}

/*
 * POST /api/leaves/preview
 * { employeeId, type, from, to, excludeId? }
 * → { days, balance, warnings, error }   (nothing is saved)
 */
export const previewLeaveHandler = async (req, res) => {
  const { type, from, to, excludeId } = req.body || {}
  const employeeId = ownEmployeeId(req.user, 'leave.write') || req.body?.employeeId

  if (!employeeId || !type || !from || !to) {
    throw new AppError(400, 'employeeId, type, from and to are required')
  }

  const data = await previewLeave({ employeeId: String(employeeId), type, from, to, excludeId })

  res.json({ success: true, data })
}

// GET /api/leaves/balances/:employeeId?year=2026
export const getLeaveBalances = async (req, res) => {
  const own = ownEmployeeId(req.user, 'leave.read')
  if (own && req.params.employeeId !== own) throw forbidden(req.user)

  const year = Number(req.query.year) || startOfToday().getUTCFullYear()
  const data = await getBalances(req.params.employeeId, year)

  res.json({ success: true, year, data })
}

// GET /api/leaves/:id/coverage (who else in the team is off)
export const getLeaveCoverage = async (req, res) => {
  const leave = await Leave.findById(req.params.id).lean()

  if (!leave) {
    throw new AppError(404, 'Leave request not found')
  }

  res.json({ success: true, data: await getCoverage(leave) })
}
