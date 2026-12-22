import { getSettings, updateSettings } from '../services/settingsService.js'
import { recalculateUnpaidPayslips } from '../services/payrollService.js'
import { syncEmployeeLeaveStatus } from '../services/leaveService.js'
import { publish } from '../services/events.js'

// GET /api/settings
export const getSettingsHandler = async (req, res) => {
  res.json({ success: true, data: await getSettings() })
}

// PUT /api/settings  { leaveAllowances?, overBalancePolicy?, currency?, numberLocale?,
//                     deductionRules?, workingDays?, holidays? }
export const updateSettingsHandler = async (req, res) => {
  const before = await getSettings()
  const data = await updateSettings(req.body)

  // New company deductions apply to every payslip not yet processed.
  let recalculated = null
  if (JSON.stringify(before.deductionRules ?? []) !== JSON.stringify(data.deductionRules ?? [])) {
    recalculated = await recalculateUnpaidPayslips()
  }

  // Holidays and working days decide who is off today.
  await syncEmployeeLeaveStatus()

  publish({
    type: 'settings.updated',
    module: 'settings',
    action: 'updated',
    summary: 'Updated company settings',
    employeeId: '',
    entityId: 'company',
    link: '/settings',
    notify: null,
  })

  const note = recalculated?.updated
    ? ` ${recalculated.updated} unpaid payslip${recalculated.updated === 1 ? ' was' : 's were'} recalculated with the new deductions.`
    : ''
  res.json({ success: true, message: `Settings saved.${note}`, data, recalculated })
}
