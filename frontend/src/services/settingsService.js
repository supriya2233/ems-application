import { apiRequest } from './apiClient'

// → { leaveAllowances, overBalancePolicy, currency, numberLocale, deductionRules, workingDays, holidays }
export const getSettings = async () => (await apiRequest('/settings')).data

// → { data, message } (the message says how many unpaid payslips were recalculated)
export const updateSettings = async (settings) => {
  const result = await apiRequest('/settings', { method: 'PUT', body: settings })
  return { data: result.data, message: result.message }
}
