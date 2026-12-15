import { useCallback } from 'react'

import { useConfirm, usePrompt, useToast } from '../common/feedbackContext'
import { getLeaveCoverage, updateLeave } from '../../services/leaveService'
import { plural } from '../../utils/leave'

/*
 * Approve / reject / cancel, shared by the Leave page and the
 * Approvals inbox. Each returns the updated leave, or null when
 * the user backed out or the request failed (a toast explains).
 *
 * Approving first checks who else in the team is off; if anyone
 * is, the user is asked to confirm.
 */
export function useLeaveActions() {
  const confirm = useConfirm()
  const prompt = usePrompt()
  const toast = useToast()

  const setStatus = useCallback(
    async (leave, status, successMessage, extra = {}) => {
      try {
        const updated = await updateLeave(leave._id, { status, ...extra })
        toast.success(successMessage)
        return updated
      } catch (error) {
        toast.error(error.message || 'Could not update the leave request')
        return null
      }
    },
    [toast],
  )

  /*
   * Approving always asks first. The question also carries anything
   * worth a second look: the team being short-staffed, or the
   * request going over the person's remaining balance (pass the
   * balance when you have it, as the Approvals inbox does).
   */
  const approve = useCallback(
    async (leave, { balance } = {}) => {
      const notes = []

      try {
        const coverage = await getLeaveCoverage(leave._id)
        if (coverage.message) notes.push(coverage.message)
      } catch {
        // If the check fails, still let the user approve.
      }

      const deficit =
        balance && balance.remaining !== null && balance.remaining !== undefined
          ? leave.days - balance.remaining
          : 0
      if (deficit > 0) {
        notes.push(
          `This goes ${plural(deficit, 'day')} over ${leave.employee}’s ${leave.type} balance (${plural(Math.max(balance.remaining, 0), 'day')} left).`,
        )
      }

      const ok = await confirm({
        title: notes.length ? 'Approve anyway?' : 'Approve this request?',
        message: [
          `${leave.employee}: ${plural(leave.days, 'working day')} of ${leave.type} leave.`,
          ...notes,
        ].join(' '),
        confirmLabel: 'Approve',
      })
      if (!ok) return null

      return setStatus(
        leave,
        'Approved',
        `Approved ${leave.employee}’s ${plural(leave.days, 'day')} of ${leave.type} leave`,
      )
    },
    [confirm, setStatus],
  )

  const reject = useCallback(
    async (leave) => {
      const reason = await prompt({
        title: 'Reject this request?',
        message: `${leave.employee} asked for ${plural(leave.days, 'day')} of ${leave.type} leave.`,
        inputLabel: 'Reason for rejecting',
        placeholder: 'e.g. Overlaps the release week; please pick other dates',
        confirmLabel: 'Reject',
        tone: 'danger',
      })
      if (reason === null) return null

      return setStatus(leave, 'Rejected', `Rejected ${leave.employee}’s leave request`, {
        decisionNote: reason,
      })
    },
    [prompt, setStatus],
  )

  const cancel = useCallback(
    async (leave) => {
      const ok = await confirm({
        title: 'Cancel this approved leave?',
        message: `The days go back to ${leave.employee}’s balance and the attendance entries are removed.`,
        confirmLabel: 'Cancel leave',
        cancelLabel: 'Keep it',
        tone: 'danger',
      })
      if (!ok) return null

      return setStatus(leave, 'Cancelled', `Cancelled ${leave.employee}’s leave`)
    },
    [confirm, setStatus],
  )

  return { approve, reject, cancel }
}
