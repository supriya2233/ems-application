import Setting from '../models/Setting.js'
import { AppError } from '../middleware/errorHandler.js'
import { LEAVE_TYPES, OVER_BALANCE_POLICIES, dayKey, fromDayKey } from './leaveRules.js'
import { CURRENCIES, NUMBER_LOCALES, setMoneyFormat } from './money.js'
import { cleanDeductionRules, deductionRulesProblem } from './payrollRules.js'
import { LEAVE_APPROVAL_MODES } from './approvalChain.js'

const SETTINGS_ID = 'company'

/* The settings document, created with defaults the first time. */
export async function getSettings() {
  const settings = await Setting.findOneAndUpdate(
    { _id: SETTINGS_ID },
    { $setOnInsert: { _id: SETTINGS_ID } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean()

  setMoneyFormat(settings) // keeps server-written amounts (activity, notes) in the company format

  return {
    ...settings,
    holidays: [...settings.holidays].sort((a, b) => new Date(a.date) - new Date(b.date)),
  }
}

/*
 * Checks and cleans what the Settings page sends, then saves it.
 * Only known fields are accepted.
 */
export async function updateSettings(input = {}) {
  const update = {}

  if (input.leaveAllowances) {
    update.leaveAllowances = {}

    for (const type of LEAVE_TYPES) {
      const value = input.leaveAllowances[type]

      if (value === null || value === '' || value === undefined) {
        update.leaveAllowances[type] = null
      } else if (Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 365) {
        update.leaveAllowances[type] = Number(value)
      } else {
        throw new AppError(400, `${type} allowance must be a whole number between 0 and 365`)
      }
    }
  }

  if (input.overBalancePolicy !== undefined) {
    if (!OVER_BALANCE_POLICIES.includes(input.overBalancePolicy)) {
      throw new AppError(400, 'Choose what happens when leave goes over the balance')
    }
    // Applies from now on: leave already approved is never changed.
    update.overBalancePolicy = input.overBalancePolicy
  }

  if (input.leaveApprovalMode !== undefined) {
    if (!LEAVE_APPROVAL_MODES.includes(input.leaveApprovalMode)) {
      throw new AppError(400, 'Choose who approves leave')
    }
    // Pending requests follow the new rule from their next decision.
    update.leaveApprovalMode = input.leaveApprovalMode
  }

  if (input.currency !== undefined) {
    if (!CURRENCIES[input.currency]) throw new AppError(400, 'Choose a currency from the list')
    update.currency = input.currency
  }

  if (input.numberLocale !== undefined) {
    if (!NUMBER_LOCALES[input.numberLocale]) throw new AppError(400, 'Choose a number format from the list')
    update.numberLocale = input.numberLocale
  }

  if (input.deductionRules !== undefined) {
    const problem = deductionRulesProblem(input.deductionRules)
    if (problem) throw new AppError(400, problem)
    update.deductionRules = cleanDeductionRules(input.deductionRules)
  }

  if (input.workingDays) {
    const days = [...new Set(input.workingDays.map(Number))].filter(
      (day) => Number.isInteger(day) && day >= 0 && day <= 6,
    )

    if (days.length === 0) {
      throw new AppError(400, 'Choose at least one working day')
    }

    update.workingDays = days.sort()
  }

  if (input.holidays) {
    const seen = new Set()

    update.holidays = input.holidays.map((holiday) => {
      const key = dayKey(holiday.date)
      const name = String(holiday.name || '').trim()

      if (!key) throw new AppError(400, 'Every holiday needs a valid date')
      if (!name) throw new AppError(400, `Give the holiday on ${key} a name`)
      if (seen.has(key)) throw new AppError(400, `There are two holidays on ${key}`)
      seen.add(key)

      return { date: fromDayKey(key), name }
    })
  }

  await Setting.updateOne({ _id: SETTINGS_ID }, { $set: update }, { upsert: true, runValidators: true })

  return getSettings()
}
