import { syncEmployeeLeaveStatus } from './leaveService.js'
import { notifyOverdueSteps } from './onboardingService.js'
import { checkDocumentExpiry } from './documentService.js'

/*
 * Background checks. They run once when the server starts, then
 * every hour (Node's own setInterval, no cron library needed).
 */
const JOBS = [
  { name: 'leave-status', run: () => syncEmployeeLeaveStatus(), report: (n) => `updated ${n} employee status(es)` },
  { name: 'onboarding-overdue', run: () => notifyOverdueSteps(), report: (n) => `sent ${n} overdue onboarding reminder(s)` },
  { name: 'document-expiry', run: () => checkDocumentExpiry(), report: (n) => `flagged ${n} expired / expiring document(s)` },
]

/*
 * Returns stop(), used on shutdown: clears the timer and waits for a
 * run that is in progress, so the database is not closed under it.
 */
export function startScheduledJobs(intervalMs = 60 * 60 * 1000) {
  let stopped = false
  let running = Promise.resolve()

  const runAll = async () => {
    for (const job of JOBS) {
      if (stopped) return
      try {
        const count = await job.run()
        if (count > 0) console.log(`[${job.name}] ${job.report(count)}`)
      } catch (error) {
        console.error(`[${job.name}] failed:`, error.message)
      }
    }
  }

  const tick = () => {
    running = running.then(runAll)
  }

  tick()
  const timer = setInterval(tick, intervalMs)

  return async function stop() {
    stopped = true
    clearInterval(timer)
    await running
  }
}
