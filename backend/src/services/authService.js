import { randomBytes } from 'node:crypto'

import User from '../models/User.js'
import Employee from '../models/Employee.js'
import Counter from '../models/Counter.js'
import { AppError } from '../middleware/errorHandler.js'
import {
  ROLES,
  ROLE_LABELS,
  createLoginLimiter,
  hashPassword,
  isEmail,
  normalizeEmail,
  passwordProblem,
  serializeCookie,
  signToken,
  verifyPassword,
  verifyToken,
} from './authRules.js'
import { permissionsFor } from './permissions.js'
import { getSettings } from './settingsService.js'
import { emailEnabled } from './mailer.js'
import { closeStreamsFor } from './liveStream.js'

export const SESSION_COOKIE = 'ems_session'

/* ---------------- Configuration (backend/.env) ---------------- */

let config = null

/*
 *   AUTH_SECRET          signs session cookies; 32+ random characters.
 *                        Required when NODE_ENV=production. In
 *                        development a random one is made at start-up
 *                        (everyone is signed out on restart).
 *   AUTH_SESSION_HOURS   how long a login lasts (default 12)
 *   COOKIE_SAMESITE      Lax (default) | Strict | None. Use None only
 *                        when the frontend is on another site than
 *                        the API; it needs HTTPS.
 *   COOKIE_SECURE        true to send the cookie over HTTPS only
 *                        (default: on in production).
 */
export function authConfig() {
  if (config) return config

  const production = process.env.NODE_ENV === 'production'
  let secret = process.env.AUTH_SECRET || ''

  if (secret.length < 32) {
    if (production) {
      throw new Error('AUTH_SECRET must be set to at least 32 random characters when NODE_ENV=production')
    }
    if (secret) console.warn('AUTH_SECRET is shorter than 32 characters; using a random one for this run instead.')
    else console.warn('AUTH_SECRET is not set: using a random one, so everyone is signed out when the server restarts.')
    secret = randomBytes(48).toString('base64url')
  }

  const sameSiteInput = String(process.env.COOKIE_SAMESITE || 'Lax').toLowerCase()
  const sameSite = { lax: 'Lax', strict: 'Strict', none: 'None' }[sameSiteInput] || 'Lax'
  const secure =
    sameSite === 'None' ||
    process.env.COOKIE_SECURE === 'true' ||
    (production && process.env.COOKIE_SECURE !== 'false')

  const hours = Number(process.env.AUTH_SESSION_HOURS)
  const ttlSeconds = Math.round((Number.isFinite(hours) && hours > 0 ? hours : 12) * 3600)

  config = { secret, sameSite, secure, ttlSeconds }
  return config
}

/* For tests: forget the cached configuration. */
export function resetAuthConfig() {
  config = null
}

/* ---------------- Sessions ---------------- */

export function sessionCookie(user) {
  const { secret, ttlSeconds, sameSite, secure } = authConfig()
  const token = signToken({ sub: String(user._id), v: user.tokenVersion || 0 }, secret, ttlSeconds)
  return serializeCookie(SESSION_COOKIE, token, { maxAge: ttlSeconds, path: '/api', sameSite, secure })
}

export function clearedCookie() {
  const { sameSite, secure } = authConfig()
  return serializeCookie(SESSION_COOKIE, '', { maxAge: 0, path: '/api', sameSite, secure })
}

/* The signed-in user for a session token, or null. */
export async function userForToken(token) {
  const claims = verifyToken(token, authConfig().secret)
  if (!claims?.sub) return null

  const user = await User.findById(claims.sub).lean().catch(() => null)
  if (!user || !user.active || (user.tokenVersion || 0) !== claims.v) return null
  return user
}

/* What the browser may know about a user. */
export function publicUser(user) {
  if (!user) return null
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role] || user.role,
    employeeId: user.employeeId || '',
    active: user.active !== false,
    emailNotifications: user.emailNotifications !== false,
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt || null,
  }
}

/* GET /api/auth/me: the user, what they may do, and their employee record. */
export async function sessionInfo(user) {
  const employee = user.employeeId
    ? await Employee.findOne(
        { employeeId: user.employeeId },
        { employeeId: 1, name: 1, initials: 1, role: 1, department: 1, status: 1 },
      ).lean()
    : null

  // How the app writes amounts (Settings → Money), known before any page draws.
  const { currency, numberLocale } = await getSettings()

  return {
    user: publicUser(user),
    permissions: permissionsFor(user),
    employee,
    company: { currency, numberLocale },
    features: { email: emailEnabled() }, // shows the "Email me notifications" switch
  }
}

/* ---------------- Login ---------------- */

const limiter = createLoginLimiter()
let dummyHash = null

export async function login({ email, password } = {}, { ip = '' } = {}) {
  const address = normalizeEmail(email)
  if (!address || !password) throw new AppError(400, 'Enter your email and password')

  const key = `${ip}|${address}`
  const wait = limiter.retryAfter(key)
  if (wait > 0) {
    const error = new AppError(429, `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}.`)
    error.retryAfter = wait
    throw error
  }

  const user = await User.findOne({ email: address }).select('+passwordHash').lean()

  // Hash anyway when the account doesn't exist, so the response time
  // doesn't reveal which emails have accounts.
  dummyHash ||= await hashPassword(randomBytes(16).toString('hex'))
  const ok = await verifyPassword(String(password), user?.passwordHash || dummyHash)

  if (!user || !ok) {
    limiter.fail(key)
    throw new AppError(401, 'That email and password don’t match an account')
  }
  if (!user.active) {
    throw new AppError(403, 'This account is switched off. Ask an admin to turn it back on.')
  }

  limiter.succeed(key)
  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() })
  delete user.passwordHash
  return user
}

/* ---------------- First run ---------------- */

export const needsSetup = async () => !(await User.exists({}))

/*
 * POST /api/auth/setup: creates the first admin, once. A counter
 * claimed atomically makes sure two people opening a fresh install
 * at the same moment can't both create an admin.
 */
export async function setupFirstAdmin(input = {}) {
  if (!(await needsSetup())) throw new AppError(409, 'EMS is already set up. Sign in instead.')

  const fields = checkUserInput({ ...input, role: 'admin' }, { requirePassword: true })

  const claim = await Counter.findOneAndUpdate(
    { _id: 'auth-setup' },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  if (claim.seq !== 1) throw new AppError(409, 'EMS is already set up. Sign in instead.')

  try {
    return await User.create({ ...fields, passwordHash: await hashPassword(input.password) })
  } catch (error) {
    // Let the next attempt try again.
    await Counter.updateOne({ _id: 'auth-setup' }, { seq: 0 })
    throw error
  }
}

/* ---------------- User management (admins) ---------------- */

function checkUserInput(input, { requirePassword = false, partial = false } = {}) {
  const fields = {}

  if (!partial || input.name !== undefined) {
    fields.name = String(input.name ?? '').trim()
    if (!fields.name) throw new AppError(400, 'Enter a name')
  }

  if (!partial || input.email !== undefined) {
    fields.email = normalizeEmail(input.email)
    if (!isEmail(fields.email)) throw new AppError(400, 'Enter a valid email')
  }

  if (!partial || input.role !== undefined) {
    if (!ROLES.includes(input.role)) throw new AppError(400, `Role must be one of: ${ROLES.join(', ')}`)
    fields.role = input.role
  }

  if (input.employeeId !== undefined) {
    fields.employeeId = String(input.employeeId ?? '').trim() || null
  }

  if (requirePassword || (input.password !== undefined && input.password !== '')) {
    const problem = passwordProblem(input.password, { email: fields.email ?? input.email })
    if (problem) throw new AppError(400, problem)
  }

  return fields
}

async function checkEmployeeLink(role, employeeId, userId = null) {
  if (role === 'employee' && !employeeId) {
    throw new AppError(400, 'An employee login must be linked to an employee record')
  }
  if (!employeeId) return

  const employee = await Employee.findOne({ employeeId }, { name: 1, status: 1 }).lean()
  if (!employee) throw new AppError(400, `No employee with the ID ${employeeId}`)
  if (employee.status === 'Inactive') throw new AppError(409, `${employee.name} is inactive, so they can’t have a login`)

  const taken = await User.findOne({ employeeId, _id: { $ne: userId } }, { email: 1 }).lean()
  if (taken) throw new AppError(409, `${employee.name} already has a login (${taken.email})`)
}

async function assertAnotherAdmin(userId) {
  const others = await User.countDocuments({ _id: { $ne: userId }, role: 'admin', active: true })
  if (others === 0) throw new AppError(409, 'There must always be at least one active admin')
}

export async function listUsers() {
  return (await User.find().sort({ role: 1, name: 1 }).lean()).map(publicUser)
}

export async function createUser(input = {}) {
  const fields = checkUserInput(input, { requirePassword: true })
  await checkEmployeeLink(fields.role, fields.employeeId)
  if (!fields.employeeId) delete fields.employeeId

  if (await User.exists({ email: fields.email })) {
    throw new AppError(409, `There is already a login for ${fields.email}`)
  }

  const user = await User.create({ ...fields, passwordHash: await hashPassword(input.password) })
  return publicUser(user)
}

/* { name?, email?, role?, employeeId?, active?, password? } */
export async function updateUser(id, input = {}, { actingUserId } = {}) {
  const before = await User.findById(id).lean()
  if (!before) throw new AppError(404, 'User not found')

  const fields = checkUserInput(input, { partial: true })
  const role = fields.role ?? before.role
  const employeeId = fields.employeeId !== undefined ? fields.employeeId : before.employeeId
  const active = input.active === undefined ? before.active : Boolean(input.active)

  if (fields.employeeId !== undefined || fields.role !== undefined) {
    await checkEmployeeLink(role, employeeId, before._id)
  }

  if (before.role === 'admin' && before.active && (role !== 'admin' || !active)) {
    if (String(before._id) === String(actingUserId)) {
      throw new AppError(409, 'You can’t remove your own admin access. Ask another admin.')
    }
    await assertAnotherAdmin(before._id)
  }

  if (fields.email && fields.email !== before.email && (await User.exists({ email: fields.email }))) {
    throw new AppError(409, `There is already a login for ${fields.email}`)
  }

  const set = { ...fields, active }
  const unset = {}
  if (set.employeeId === null) {
    delete set.employeeId
    unset.employeeId = 1
  }

  // New password, switched off or a different role: end their sessions.
  const endSessions = Boolean(input.password) || (!active && before.active) || role !== before.role
  if (input.password) set.passwordHash = await hashPassword(input.password)

  const update = { $set: set }
  if (Object.keys(unset).length) update.$unset = unset
  if (endSessions) update.$inc = { tokenVersion: 1 }

  const user = await User.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true }).lean()
  if (endSessions) closeStreamsFor(String(user._id))
  return publicUser(user)
}

/* PUT /api/auth/password { currentPassword, newPassword } */
export async function changeOwnPassword(userId, { currentPassword, newPassword } = {}) {
  const user = await User.findById(userId).select('+passwordHash').lean()
  if (!user) throw new AppError(404, 'User not found')

  if (!(await verifyPassword(String(currentPassword ?? ''), user.passwordHash))) {
    throw new AppError(400, 'Your current password is not right')
  }
  const problem = passwordProblem(newPassword, { email: user.email })
  if (problem) throw new AppError(400, problem)

  // Every other session ends; the caller gets a fresh cookie.
  return User.findByIdAndUpdate(
    userId,
    { passwordHash: await hashPassword(newPassword), $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' },
  ).lean()
}

/* An employee was archived: their login stops working too. */
export async function deactivateLoginsFor(employeeId) {
  const users = await User.find({ employeeId, active: true }, { _id: 1 }).lean()
  if (users.length === 0) return 0
  await User.updateMany({ _id: { $in: users.map((user) => user._id) } }, { active: false, $inc: { tokenVersion: 1 } })
  users.forEach((user) => closeStreamsFor(String(user._id)))
  return users.length
}
