import { apiRequest } from './apiClient'

/*
 * Salary history (pay is payroll data: admins, or the person themselves).
 * See backend/src/services/salaryRules.js for the rules.
 */

// { employeeId, name, joiningMonth, current, history, lastProcessedMonth, allowedMonths: { from, to } }
export const getSalaryHistory = async (employeeId) =>
  (await apiRequest(`/salaries/employee/${encodeURIComponent(employeeId)}`)).data

// { employeeId, effectiveMonth: 'YYYY-MM', basic, allowances, deductions, reason, note } → { entry, recalculated }
export const createSalary = (entry) => apiRequest('/salaries', { method: 'POST', body: entry })

export const deleteSalary = (id) => apiRequest(`/salaries/${id}`, { method: 'DELETE' })
