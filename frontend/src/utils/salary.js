/* Helpers for showing salary history. */

export const SALARY_REASONS = ['Joining', 'Increment', 'Promotion', 'Correction', 'Other']

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/* "2027-01" → "Jan 2027" (long: "January 2027") */
export function monthName(key, { long = false } = {}) {
  const [year, month] = String(key ?? '').split('-').map(Number)
  if (!year || !month) return ''
  return `${(long ? LONG_MONTHS : MONTHS)[month - 1]} ${year}`
}

/* Before leave and absences: basic + allowances − regular deductions */
export const monthlyNet = (entry) =>
  entry ? Number(entry.basic || 0) + Number(entry.allowances || 0) - Number(entry.deductions || 0) : 0

/* +9.8% / −2% / '' */
export const percentText = (percent) =>
  percent === null || percent === undefined ? '' : `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`
