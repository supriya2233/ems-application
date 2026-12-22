import express from 'express'
import { allow } from '../middleware/auth.js'

import { getAnalytics } from '../controllers/analyticsController.js'
import { catalog, runReport } from '../services/reports.js'

/* Analytics and Reports: read-only views calculated from live data. */

export const analyticsRouter = express.Router()
analyticsRouter.get('/', allow('analytics.read'), getAnalytics)

export const reportsRouter = express.Router()

// Reports a role may not open (a manager can't see the payroll
// register) are left out of the catalog and refused when asked for.
reportsRouter.get('/', allow('reports.read'), async (req, res) => {
  res.status(200).json({ success: true, data: await catalog({ user: req.user }) })
})

reportsRouter.get('/:id', allow('reports.read'), async (req, res) => {
  res.status(200).json({ success: true, data: await runReport(req.params.id, req.query, { user: req.user }) })
})
