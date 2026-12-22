/*
 * Who may do what: ONE table, used by
 *   - the route guards (middleware/auth.js → allow('leave.decide'))
 *   - the live stream (which events a browser tab may receive)
 *   - the frontend, which gets the list in GET /api/auth/me and
 *     hides what the person can't use.
 * Pure (no database), tested in test/permissions.test.js.
 *
 * Roles:
 *   admin     everything
 *   manager   sees the workspace except payroll; approves leave,
 *             runs tasks, attendance and reviews; no deletes, no
 *             settings, no user management
 *   employee  only their own things ("My space"): profile, leave,
 *             tasks, payslips, announcements for them. Those routes
 *             check ownership themselves (see ownEmployeeId below).
 */
import { AppError } from '../middleware/errorHandler.js'

const A = ['admin']
const AM = ['admin', 'manager']
const ALL = ['admin', 'manager', 'employee']

export const PERMISSIONS = {
  'dashboard.read': AM,
  'approvals.read': AM,

  'employees.read': AM,
  'employees.write': A,
  'departments.read': AM,
  'departments.write': A,

  'tasks.read': AM,
  'tasks.write': AM,
  'tasks.delete': A,

  'attendance.read': AM,
  'attendance.write': AM,
  'attendance.delete': A,

  'leave.read': AM,
  'leave.write': AM, // file or edit leave for anyone
  'leave.decide': AM, // approve, reject, cancel anyone's leave
  'leave.delete': A,

  'payroll.read': A,
  'payroll.write': A,

  'recruitment.read': AM,
  'recruitment.write': A,
  'onboarding.read': AM,
  'onboarding.write': A,
  'offboarding.read': AM,
  'offboarding.write': A,

  'performance.read': AM,
  'performance.write': AM,
  'performance.delete': A,

  'documents.read': AM,
  'documents.write': A,
  'assets.read': AM,
  'assets.write': A,

  'announcements.read': ALL, // employees see the ones meant for them
  'announcements.write': A,

  'notifications.read': AM,
  'activity.read': AM,
  'analytics.read': AM,
  'reports.read': AM,

  'settings.read': ALL, // holidays and working days, needed to count leave
  'settings.write': A,
  'users.read': A, // incl. login changes in the activity log
  'users.manage': A,
}

export function can(user, permission) {
  if (!user || !user.role) return false
  const roles = PERMISSIONS[permission]
  if (!roles) throw new Error(`Unknown permission "${permission}"`)
  return roles.includes(user.role)
}

/* Every permission the user has (sent to the frontend). */
export const permissionsFor = (user) =>
  Object.keys(PERMISSIONS).filter((permission) => PERMISSIONS[permission].includes(user?.role))

/*
 * Can this user read records of an activity module ("leave",
 * "payroll", ...)? Modules without a read permission of their own
 * (e.g. "settings") are visible to admins and managers.
 */
export function canReadModule(user, module) {
  const permission = `${module}.read`
  return PERMISSIONS[permission] ? can(user, permission) : can(user, 'activity.read')
}

/* Activity modules this user must not see (e.g. ['payroll'] for a manager). */
export const hiddenModules = (user, modules) => modules.filter((module) => !canReadModule(user, module))

/*
 * For routes an employee may use on their own records:
 *   null         the user may see everyone's (has `permission`)
 *   'EMP007'     only records of this employee
 *   throws 403   neither
 */
export function ownEmployeeId(user, permission) {
  if (can(user, permission)) return null
  if (user?.employeeId) return user.employeeId
  throw forbidden(user)
}

export function forbidden(user) {
  const role = user?.role ? `${user.role[0].toUpperCase()}${user.role.slice(1)}` : 'Your'
  return new AppError(403, `${role === 'Your' ? 'Your role' : `The ${role} role`} can’t do this. Ask an admin if you need access.`)
}

/*
 * Live stream: should this tab receive the message, and in what
 * form? Returns the data to send, or null to skip it.
 *   activity       admins all; managers modules they can read;
 *                  employees only events about themselves and
 *                  announcements, reduced to what a page needs to
 *                  refresh (no summaries about anyone else)
 *   notification   the HR inbox: admins and managers (per module)
 */
export function visibleEvent(user, eventName, data) {
  if (!user) return null
  if (user.role === 'admin') return data

  if (eventName === 'activity') {
    if (user.role === 'employee') {
      const aboutThem = user.employeeId && data.employeeId === user.employeeId
      if (!aboutThem && data.module !== 'announcements') return null
      return { id: data.id, at: data.at, type: data.type, module: data.module, employeeId: data.employeeId, clientId: data.clientId }
    }
    return canReadModule(user, data.module) ? data : null
  }

  if (eventName === 'notification' || eventName === 'notifications-read') {
    if (!can(user, 'notifications.read')) return null
    const module = String(data.type || '').split('.')[0]
    return !module || canReadModule(user, module) ? data : null
  }

  return data
}
