/*
 * Amounts in the company's currency and number format (Settings → Money).
 * The format arrives with the session (AuthProvider), before any page
 * draws; the Settings page updates it right after saving.
 * 125000 → "₹1,25,000" / "$125,000" / "125.000 €"
 */

let format = { currency: 'INR', numberLocale: 'en-IN' }
let formatter = null

export function setMoneyFormat(next) {
  if (!next?.currency || !next?.numberLocale) return
  format = { currency: next.currency, numberLocale: next.numberLocale }
  formatter = null
}

export const moneyFormat = () => ({ ...format })

export function formatMoney(value) {
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(format.numberLocale, { style: 'currency', currency: format.currency, maximumFractionDigits: 0 })
    } catch {
      formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
    }
  }
  return formatter.format(Math.round(Number(value || 0)))
}

/* Plain numbers (counts) in the company's number format: 125000 → "1,25,000" */
export const formatNumber = (value) => Number(value || 0).toLocaleString(format.numberLocale)
