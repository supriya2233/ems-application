/*
 * Who may approve whose leave (Settings → Leave approval). Pure,
 * tested in test/approvalChain.test.js.
 *
 *   any       any manager or admin decides (one step)
 *   manager   a manager decides only for people below them in the
 *             reporting line (Employee.manager, followed upwards);
 *             admins decide for anyone (one step)
 *   two-step  the person's nearest manager with a login approves
 *             first, then an admin gives the final approval. With no
 *             such manager it goes straight to an admin.
 *
 * An admin's approval is always final, at any step. Rejecting ends
 * the request at any step.
 */
export const LEAVE_APPROVAL_MODES = ['any', 'manager', 'two-step']
export const DEFAULT_LEAVE_APPROVAL_MODE = 'any'

export const approvalModeOf = (settings) =>
  LEAVE_APPROVAL_MODES.includes(settings?.leaveApprovalMode) ? settings.leaveApprovalMode : DEFAULT_LEAVE_APPROVAL_MODE

const MAX_DEPTH = 20

/*
 * The names above `name` in the reporting line, nearest first.
 *   managerChain('Ananya Rao', { 'Ananya Rao': 'Arjun Mehta', 'Arjun Mehta': 'Arjun Mehta' })
 *   → ['Arjun Mehta']
 * Stops at someone who is their own manager, at a loop, or after 20.
 */
export function managerChain(name, managerOf) {
  const chain = []
  const seen = new Set([name])
  let current = managerOf[name]
  while (current && !seen.has(current) && chain.length < MAX_DEPTH) {
    chain.push(current)
    seen.add(current)
    current = managerOf[current]
  }
  return chain
}

/* The nearest name in the chain who can sign in as a manager or admin, or null. */
export const firstApproverIn = (chain, approverNames) => chain.find((name) => approverNames.has(name)) || null

/*
 * Which step a Pending request is at:
 *   'manager'  two-step, no manager has approved yet, and there is one
 *   'final'    otherwise
 */
export function leaveStage({ mode, firstApprover, managerApproved }) {
  return mode === 'two-step' && !managerApproved && firstApprover ? 'manager' : 'final'
}

/* Who the request waits for, in words (for the inbox and My space). */
export function waitingFor({ mode, firstApprover, managerApproved }) {
  const stage = leaveStage({ mode, firstApprover, managerApproved })
  if (stage === 'manager') return firstApprover
  if (mode === 'any') return 'a manager or admin'
  if (mode === 'manager') return firstApprover ? `${firstApprover} or an admin` : 'an admin'
  return 'an admin'
}

/*
 * May this person approve / reject / cancel this request, and is
 * their approval the final one?
 *   → { problem: '' | why not, final: boolean }
 *
 * role, approverName: the person deciding
 * employeeName, chain, firstApprover, managerApproved: the request
 * (own-leave and status rules are leaveRules.decisionProblem's job)
 */
export function chainDecision({ mode, action, role, approverName, employeeName, chain, firstApprover, managerApproved }) {
  if (role === 'admin') return { problem: '', final: true }
  if (role !== 'manager') return { problem: 'Only a manager or admin can do this.', final: false }
  if (mode === 'any') return { problem: '', final: true }

  const inLine = Boolean(approverName) && chain.includes(approverName)
  const who = mode === 'manager' ? waitingFor({ mode, firstApprover }) : firstApprover ? `${firstApprover} or an admin` : 'an admin'
  if (!inLine) {
    return { problem: `${employeeName} doesn’t report to you, so ${who} decides on their leave.`, final: false }
  }

  if (mode === 'manager' || action === 'cancel') return { problem: '', final: true }

  // two-step
  if (leaveStage({ mode, firstApprover, managerApproved }) === 'final') {
    return {
      problem: managerApproved
        ? 'A manager already approved this request; the final approval is an admin’s.'
        : 'This request goes straight to an admin.',
      final: false,
    }
  }
  // At the manager step, a reject ends it; an approve sends it to an admin.
  return { problem: '', final: action === 'reject' }
}
