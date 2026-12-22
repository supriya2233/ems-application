import { AppError } from './errorHandler.js'
import { parseCookies } from '../services/authRules.js'
import { SESSION_COOKIE, userForToken } from '../services/authService.js'
import { can, forbidden } from '../services/permissions.js'
import { requestContext } from '../services/events.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/*
 * Cross-site request forgery guard. The session is a cookie, which a
 * browser attaches even to requests another website triggers. Every
 * request that changes something must therefore carry the
 * X-Client-Id header: a page on another site can't add a custom
 * header without the browser asking this server first (CORS
 * preflight), and CORS only says yes to the EMS frontend.
 * The EMS frontend sends the header on every API call
 * (services/apiClient.js); scripts must send it too.
 */
export function csrfGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method) || req.get('X-Client-Id')) return next()
  next(new AppError(403, 'Missing X-Client-Id header (required on requests that change data)'))
}

/* Reads the session cookie; sets req.user (or null). Never refuses. */
export async function authenticate(req, res, next) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  req.user = token ? await userForToken(token) : null

  // The activity log names whoever made the change.
  const store = requestContext.getStore()
  if (store && req.user) {
    store.actor = req.user.name
    store.actorId = String(req.user._id) // so nobody is emailed about their own action
  }

  next()
}

export function requireAuth(req, res, next) {
  if (req.user) return next()
  next(new AppError(401, 'Please sign in'))
}

/*
 * router.post('/', allow('tasks.write'), createTask)
 * Several permissions: any one of them is enough.
 */
export function allow(...permissions) {
  const guard = (req, res, next) => {
    if (!req.user) return next(new AppError(401, 'Please sign in'))
    if (permissions.some((permission) => can(req.user, permission))) return next()
    next(forbidden(req.user))
  }
  guard.permissions = permissions // read by test/api/route-guards.test.js
  return guard
}

/*
 * For routes an employee may also use on their own records (their
 * leave, tasks, payslips). The handler narrows what they see with
 * ownEmployeeId() from services/permissions.js.
 */
export function allowSelfOr(...permissions) {
  const guard = (req, res, next) => {
    if (!req.user) return next(new AppError(401, 'Please sign in'))
    if (permissions.some((permission) => can(req.user, permission)) || req.user.employeeId) return next()
    next(forbidden(req.user))
  }
  guard.permissions = permissions
  guard.selfAllowed = true
  return guard
}
