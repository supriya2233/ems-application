import User from '../models/User.js'
import { AppError } from '../middleware/errorHandler.js'
import { publish } from '../services/events.js'
import { closeStreamsFor } from '../services/liveStream.js'
import {
  changeOwnPassword,
  clearedCookie,
  createUser,
  listUsers,
  login,
  needsSetup,
  sessionCookie,
  sessionInfo,
  setupFirstAdmin,
  updateUser,
} from '../services/authService.js'

/* GET /api/auth/status → { needsSetup, signedIn } (public) */
export const getStatus = async (req, res) => {
  res.json({ success: true, data: { needsSetup: await needsSetup(), signedIn: Boolean(req.user) } })
}

/* POST /api/auth/setup { name, email, password } (only on a fresh install) */
export const setup = async (req, res) => {
  const user = await setupFirstAdmin(req.body)
  res.set('Set-Cookie', sessionCookie(user))
  res.status(201).json({ success: true, message: `Welcome, ${user.name}`, data: await sessionInfo(user.toObject()) })
}

/* POST /api/auth/login { email, password } */
export const signIn = async (req, res) => {
  const user = await login(req.body, { ip: req.ip })
  res.set('Set-Cookie', sessionCookie(user))
  res.json({ success: true, message: `Signed in as ${user.name}`, data: await sessionInfo(user) })
}

/* POST /api/auth/logout (this browser; other devices stay signed in) */
export const signOut = async (req, res) => {
  // Its live streams close too (other devices reconnect on their own).
  if (req.user) closeStreamsFor(String(req.user._id))
  res.set('Set-Cookie', clearedCookie())
  res.json({ success: true, message: 'Signed out' })
}

/* GET /api/auth/me */
export const me = async (req, res) => {
  if (!req.user) throw new AppError(401, 'Please sign in')
  res.json({ success: true, data: await sessionInfo(req.user) })
}

/* PUT /api/auth/password { currentPassword, newPassword } */
export const changePassword = async (req, res) => {
  const user = await changeOwnPassword(req.user._id, req.body)
  // Other sessions end (tokenVersion went up); this one continues.
  res.set('Set-Cookie', sessionCookie(user))
  res.json({ success: true, message: 'Password changed. You were signed out everywhere else.' })
}

/* PUT /api/auth/preferences { emailNotifications } (your own login only) */
export const putPreferences = async (req, res) => {
  const value = req.body?.emailNotifications
  if (typeof value !== 'boolean') throw new AppError(400, 'emailNotifications must be true or false')
  const user = await User.findByIdAndUpdate(req.user._id, { emailNotifications: value }, { returnDocument: 'after' }).lean()
  res.json({
    success: true,
    message: value ? 'You’ll get notifications by email' : 'Email notifications are off',
    data: await sessionInfo(user),
  })
}

/* ---------------- /api/users (admins) ---------------- */

// User changes go to the activity log, never with the password.
function logUserChange(action, user, summary) {
  publish({ type: `users.${action}`, module: 'users', action, summary, entityId: user.id, link: '/users', employeeId: user.employeeId || undefined })
}

export const getUsers = async (req, res) => {
  const data = await listUsers()
  res.json({ success: true, count: data.length, data })
}

export const postUser = async (req, res) => {
  const user = await createUser(req.body)
  logUserChange('created', user, `Created a ${user.roleLabel} login for ${user.name} (${user.email})`)
  res.status(201).json({ success: true, message: `Login created for ${user.name}`, data: user })
}

export const putUser = async (req, res) => {
  const user = await updateUser(req.params.id, req.body, { actingUserId: req.user._id })

  const changes = []
  if (req.body.role !== undefined) changes.push(`role ${user.roleLabel}`)
  if (req.body.active !== undefined) changes.push(user.active ? 'switched on' : 'switched off')
  if (req.body.password) changes.push('password reset')
  logUserChange('updated', user, `Updated ${user.name}’s login${changes.length ? ` (${changes.join(', ')})` : ''}`)

  res.json({ success: true, message: `${user.name}’s login updated`, data: user })
}
