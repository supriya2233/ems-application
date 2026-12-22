import Leave from '../models/Leave.js'
import { approvalContext, getCoverage, loadApprovalDirectory, overBalance } from '../services/leaveService.js'
import { chainDecision } from '../services/approvalChain.js'
import { getOverdueSteps } from '../services/onboardingService.js'
import { getDocumentAlerts } from '../services/documentService.js'

const documentSummary = (document) => ({
  _id: document._id,
  documentId: document.documentId,
  documentName: document.documentName,
  documentType: document.documentType,
  employeeId: document.employeeId,
  employeeName: document.employeeName,
  expiryDate: document.expiryDate,
  status: document.status,
})

/*
 * GET /api/approvals
 * Everything waiting for a decision or action, oldest first.
 * Each item has a `kind`:
 *   leave            a pending leave request (approve / reject)
 *   onboarding-step  an overdue onboarding checklist step (mark done)
 *   document-expiry  a document expired or expiring within 30 days (renew)
 *   document-verify  a document waiting for verification (verify)
 */
export const getApprovals = async (req, res) => {
  const [allPending, directory] = await Promise.all([
    Leave.find({ status: 'Pending' }).sort({ createdAt: 1 }).lean(),
    loadApprovalDirectory(),
  ])

  // Who may act on each request (Settings → Leave approval). A manager
  // sees only the ones they can decide; admins see them all.
  const approverName = directory.nameOf[req.user.employeeId] || ''
  const withChain = allPending.map((leave) => {
    const context = approvalContext(leave, directory)
    const own = leave.employeeId && leave.employeeId === req.user.employeeId
    const decision = chainDecision({ ...context, action: 'approve', role: req.user.role, approverName })
    return { leave, context, own, decision }
  })
  const pending = withChain.filter(({ decision, own }) => req.user.role === 'admin' || (!decision.problem && !own))

  const leaveItems = await Promise.all(
    pending.map(async ({ leave, context, decision }) => {
      // Approving counts approved leave only (others may still be rejected).
      const [over, coverage] = await Promise.all([overBalance(leave), getCoverage(leave)])
      const { balance } = over
      const warnings = [over.note, coverage.message].filter(Boolean)

      return {
        kind: 'leave',
        id: String(leave._id),
        requestedAt: leave.createdAt,
        leave,
        balance,
        coverage,
        warnings,
        // { policy, days }: lets the inbox say "needs an admin" / "blocked" / "N unpaid"
        overBalance: over.over ? { policy: over.policy, days: over.over } : null,
        // Which step it is at, and whether this person's "approve" is the final one.
        approval: {
          mode: context.mode,
          stage: context.stage,
          waitingFor: context.waitingFor,
          managerApproval: leave.managerApproval?.at ? leave.managerApproval : null,
          final: decision.final,
        },
      }
    }),
  )

  const overdue = await getOverdueSteps()

  const onboardingItems = overdue.map(({ record, step }) => ({
    kind: 'onboarding-step',
    id: `${record._id}-${step.key}`,
    requestedAt: step.dueDate, // "waiting since" the due date
    onboarding: {
      _id: record._id,
      onboardingId: record.onboardingId,
      employeeId: record.employeeId,
      employeeName: record.employeeName,
      department: record.department,
      joiningDate: record.joiningDate,
    },
    step,
  }))

  const { expiry, unverified } = await getDocumentAlerts()

  // Expired / expiring: "waiting since" the start of the 30-day warning
  // (expired ones since their expiry date), so the oldest come first.
  const expiryItems = expiry.map(({ document, state, daysLeft }) => ({
    kind: 'document-expiry',
    id: `document-expiry-${document._id}`,
    requestedAt:
      state === 'expired'
        ? document.expiryDate
        : new Date(new Date(document.expiryDate).getTime() - 30 * 24 * 60 * 60 * 1000),
    document: documentSummary(document),
    state,
    daysLeft,
  }))

  const verifyItems = unverified.map((document) => ({
    kind: 'document-verify',
    id: `document-verify-${document._id}`,
    requestedAt: document.createdAt,
    document: documentSummary(document),
  }))

  const items = [...leaveItems, ...onboardingItems, ...expiryItems, ...verifyItems].sort(
    (a, b) => new Date(a.requestedAt) - new Date(b.requestedAt),
  )

  res.json({ success: true, count: items.length, data: items })
}
