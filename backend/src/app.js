import express from 'express'
import cors from 'cors'
import leaveRoutes from './routes/leaveRoutes.js'
import employeeRoutes from './routes/employeeRoutes.js'
import departmentRoutes from './routes/departmentRoutes.js'
import dashboardRoutes from './routes/dashboardRoutes.js'
import taskRoutes from './routes/taskRoutes.js'
import attendanceRoutes from './routes/attendanceRoutes.js'
import payrollRoutes from './routes/payrollRoutes.js'
import salaryRoutes from './routes/salaryRoutes.js'
import recruitmentRoutes from './routes/recruitmentRoutes.js'
import onboardingRoutes from './routes/onboardingRoutes.js'
import performanceRoutes from './routes/performanceRoutes.js'
import documentRoutes from './routes/documentRoutes.js'
import assetRoutes from './routes/assetRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import activityRoutes from './routes/activityRoutes.js'
import settingsRoutes from './routes/settingsRoutes.js'
import approvalRoutes from './routes/approvalRoutes.js'
import offboardingRoutes from './routes/offboardingRoutes.js'
import announcementRoutes from './routes/announcementRoutes.js'
import { analyticsRouter, reportsRouter } from './routes/insightRoutes.js'
import { authRouter, userRouter } from './routes/authRoutes.js'
import { authenticate, csrfGuard, requireAuth } from './middleware/auth.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'
import { clientContext } from './services/events.js'
import { registerListeners } from './services/listeners.js'
import { registerEmailListener } from './services/emailNotifications.js'
import { streamHandler } from './services/liveStream.js'
import mongoose from 'mongoose'

/*
 * The Express app: middleware, routes and error handling.
 * server.js connects the database and listens; tests (test/api/)
 * start this same app on a free port.
 */
const app = express()

app.disable('x-powered-by')

// Behind a reverse proxy (nginx, a cloud load
// balancer): TRUST_PROXY=1 makes req.ip the visitor's address, which
// the failed-login limiter counts by.
if (process.env.TRUST_PROXY) {
  const value = process.env.TRUST_PROXY
  app.set('trust proxy', /^\d+$/.test(value) ? Number(value) : value === 'true' ? true : value)
}

// Only the EMS frontend may call the API from a browser. Add more
// origins (comma-separated) with CORS_ORIGINS in backend/.env.
const allowedOrigins = (
  process.env.CORS_ORIGINS ||
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(
  cors({
    origin(origin, callback) {
      // No Origin header: same-origin, curl, server-to-server.
      callback(null, !origin || allowedOrigins.includes(origin))
    },
    // The session is a cookie, so the browser must be allowed to send it.
    credentials: true,
  }),
)

// Basic security headers (what helmet would set for a JSON API).
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  })
  next()
})

app.use(express.json({ limit: '1mb' }))

// Remembers which browser tab sent the request (X-Client-Id), so
// that tab can skip the toast for its own action.
app.use(clientContext)

// Who is signed in (session cookie → req.user), and the cross-site
// request guard for anything that changes data. See middleware/auth.js.
app.use('/api', authenticate, csrfGuard)

// What happens after a save: activity log, notifications, live push.
registerListeners()
registerEmailListener()

// Healthy only when the database answers too; 503 otherwise, so a
// load balancer or the frontend can tell "up" from "up but broken".
app.get('/api/health', async (req, res) => {
  const connected = mongoose.connection.readyState === 1
  let database = connected ? 'connected' : 'disconnected'

  if (connected) {
    try {
      await mongoose.connection.db.admin().ping()
    } catch {
      database = 'unreachable'
    }
  }

  const ok = database === 'connected'
  res.status(ok ? 200 : 503).json({
    success: ok,
    message: ok ? 'EMS backend is running' : 'EMS backend is running but the database is not reachable',
    database,
    uptime: Math.round(process.uptime()),
  })
})

// Sign-in, first-run setup and "who am I" (partly public).
app.use('/api/auth', authRouter)

// Everything below needs a signed-in user; each route then checks
// the role (services/permissions.js).
// (/api/health above stays public for load balancers.)
app.use('/api', requireAuth)

app.use('/api/users', userRouter)
app.use('/api/employees', employeeRoutes)
app.use('/api/departments', departmentRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/tasks', taskRoutes)
app.use('/api/attendance', attendanceRoutes)
app.use('/api/leaves', leaveRoutes)
app.use('/api/payroll', payrollRoutes)
app.use('/api/salaries', salaryRoutes)
app.use(
  '/api/recruitment',
  recruitmentRoutes,
)
app.use('/api/onboarding', onboardingRoutes)
app.use('/api/performance', performanceRoutes)
app.use('/api/documents', documentRoutes)
app.use('/api/assets', assetRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/activity', activityRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/approvals', approvalRoutes)
app.use('/api/offboarding', offboardingRoutes)
app.use('/api/announcements', announcementRoutes)
app.use('/api/analytics', analyticsRouter)
app.use('/api/reports', reportsRouter)

// Live updates (Server-Sent Events): one long-lived connection per tab.
app.get('/api/stream', streamHandler)

// Unknown /api URLs get a JSON 404; any thrown error ends up in
// errorHandler, which sends a readable message.
app.use('/api', notFound)
app.use(errorHandler)

export default app
