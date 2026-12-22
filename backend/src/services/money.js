/*
 * The company's currency and number format (Settings → Money).
 * Amounts are stored as plain whole numbers; this only changes how
 * they are written. Changing the currency never converts anything.
 */

export const CURRENCIES = {
  INR: 'Indian rupee (₹)',
  USD: 'US dollar ($)',
  EUR: 'Euro (€)',
  GBP: 'Pound sterling (£)',
  AED: 'UAE dirham (AED)',
  SGD: 'Singapore dollar (S$)',
  AUD: 'Australian dollar (A$)',
  CAD: 'Canadian dollar (CA$)',
}

// How thousands are grouped and which separators are used.
export const NUMBER_LOCALES = {
  'en-IN': '1,25,000 (India)',
  'en-US': '125,000 (US / international)',
  'en-GB': '125,000 (UK)',
  'de-DE': '125.000 (Germany, much of Europe)',
  'fr-FR': '125 000 (France)',
}

export const DEFAULT_MONEY = { currency: 'INR', numberLocale: 'en-IN' }

let current = { ...DEFAULT_MONEY }

/* The company's choice, from the settings document (kept by settingsService). */
export function setMoneyFormat({ currency, numberLocale } = {}) {
  current = {
    currency: CURRENCIES[currency] ? currency : DEFAULT_MONEY.currency,
    numberLocale: NUMBER_LOCALES[numberLocale] ? numberLocale : DEFAULT_MONEY.numberLocale,
  }
}

export const moneyFormat = () => ({ ...current })

/* 125000 → "₹1,25,000" (or "$125,000", "125.000 €" …) */
export function formatMoney(value, format = current) {
  return new Intl.NumberFormat(format.numberLocale, {
    style: 'currency',
    currency: format.currency,
    maximumFractionDigits: 0,
  }).format(Math.round(Number(value || 0)))
}
