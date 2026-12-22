// .env first: app.js reads CORS_ORIGINS and TRUST_PROXY as it loads.
import 'dotenv/config'
import mongoose from 'mongoose'

import app from './app.js'
import connectDB from './config/db.js'
import { authConfig } from './services/authService.js'
import { startScheduledJobs } from './services/jobs.js'
import { closeAllClients } from './services/liveStream.js'

const PORT = process.env.PORT || 5000

const startServer = async () => {
  // Fails here (not on the first login) when AUTH_SECRET is missing in production.
  try {
    authConfig()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }

  await connectDB()

  // Background checks (leave status, overdue onboarding steps):
  // run now, then every hour. See services/jobs.js.
  const stopJobs = startScheduledJobs()

  const server = app.listen(PORT, () => {
    console.log(
      `EMS backend running on http://localhost:${PORT}`,
    )
  })

  // Ctrl+C / container stop: stop taking requests, close the live
  // streams, let a running job finish, then close the database.
  let shuttingDown = false
  const shutdown = async (signal) => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`${signal} received, shutting down…`)

    // Give up after 10 s so a stuck connection cannot block exit.
    const force = setTimeout(() => {
      console.error('Forced exit after 10 s')
      process.exit(1)
    }, 10000)
    force.unref()

    try {
      closeAllClients()
      await new Promise((resolve) => server.close(resolve))
      await stopJobs()
      await mongoose.connection.close()
      process.exit(0)
    } catch (error) {
      console.error('Shutdown failed:', error)
      process.exit(1)
    }
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

startServer()