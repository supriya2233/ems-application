import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import Button from '../components/common/Button'
import PageHeader from '../components/common/PageHeader'
import { useToast } from '../components/common/feedbackContext'
import { getSettings, updateSettings } from '../services/settingsService'
import { LEAVE_TYPES, formatDay, toInputDate } from '../utils/leave'
import { formatMoney, setMoneyFormat } from '../utils/money'

// Displayed Monday-first; values are JavaScript weekdays (0 = Sunday).
const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
]

const OVER_BALANCE_POLICIES = [
  { value: 'admin', label: 'Warn, and only admins approve', hint: 'Anyone can request extra days; a manager sees “needs an admin”.' },
  { value: 'block', label: 'Don’t allow it', hint: 'A request beyond the balance can’t be sent or approved.' },
  { value: 'unpaid', label: 'Make the extra days unpaid', hint: 'It can be approved; the days beyond the balance are deducted in payroll.' },
]

// Same as backend/src/services/approvalChain.js (the server checks them).
const LEAVE_APPROVAL_MODES = [
  { value: 'any', label: 'Any manager or admin', hint: 'One approval, from any manager or admin.' },
  { value: 'manager', label: 'Their own manager or an admin', hint: 'A manager decides only for people who report to them (directly or further down).' },
  { value: 'two-step', label: 'Their manager, then an admin', hint: 'Their manager approves first, then an admin gives the final approval. With no manager who can sign in, it goes straight to an admin.' },
]

// Same lists as backend/src/services/money.js (the server checks them).
const CURRENCIES = {
  INR: 'Indian rupee (₹)',
  USD: 'US dollar ($)',
  EUR: 'Euro (€)',
  GBP: 'Pound sterling (£)',
  AED: 'UAE dirham (AED)',
  SGD: 'Singapore dollar (S$)',
  AUD: 'Australian dollar (A$)',
  CAD: 'Canadian dollar (CA$)',
}
const NUMBER_LOCALES = {
  'en-IN': '1,25,000 (India)',
  'en-US': '125,000 (US / international)',
  'en-GB': '125,000 (UK)',
  'de-DE': '125.000 (Germany, much of Europe)',
  'fr-FR': '125 000 (France)',
}

const example = (currency, numberLocale) => {
  try {
    return new Intl.NumberFormat(numberLocale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(125000)
  } catch {
    return ''
  }
}

// One select for "how it is worked out": kind + base together.
const RULE_KINDS = [
  { value: 'percent-basic', label: '% of basic' },
  { value: 'percent-gross', label: '% of gross' },
  { value: 'fixed', label: 'Fixed amount' },
]
const ruleToForm = (rule) => ({
  name: rule.name,
  how: rule.kind === 'fixed' ? 'fixed' : `percent-${rule.base || 'basic'}`,
  value: String(rule.value ?? ''),
  cap: rule.cap === null || rule.cap === undefined ? '' : String(rule.cap),
  enabled: rule.enabled !== false,
})
const ruleFromForm = (rule) => ({
  name: rule.name,
  kind: rule.how === 'fixed' ? 'fixed' : 'percent',
  base: rule.how === 'fixed' ? null : rule.how.replace('percent-', ''),
  value: rule.value === '' ? '' : Number(rule.value),
  cap: rule.how === 'fixed' || rule.cap === '' ? null : Number(rule.cap),
  enabled: rule.enabled,
})
const emptyRule = { name: '', how: 'percent-basic', value: '', cap: '', enabled: true }

const toForm = (settings) => ({
  leaveAllowances: Object.fromEntries(
    LEAVE_TYPES.map((type) => [type, settings.leaveAllowances?.[type] ?? '']),
  ),
  overBalancePolicy: settings.overBalancePolicy ?? 'admin',
  leaveApprovalMode: settings.leaveApprovalMode ?? 'any',
  currency: settings.currency ?? 'INR',
  numberLocale: settings.numberLocale ?? 'en-IN',
  deductionRules: (settings.deductionRules ?? []).map(ruleToForm),
  workingDays: settings.workingDays ?? [1, 2, 3, 4, 5],
  holidays: (settings.holidays ?? []).map((holiday) => ({
    date: toInputDate(holiday.date),
    name: holiday.name,
  })),
})

/*
 * Company settings used by leave:
 *  - yearly allowance per leave type (empty = no limit)
 *  - working days of the week
 *  - company holidays
 * Changing them re-counts future requests; saved leave keeps its days.
 */
function Settings() {
  const toast = useToast()

  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [newHoliday, setNewHoliday] = useState({ date: '', name: '' })

  useEffect(() => {
    getSettings()
      .then((data) => {
        setForm(toForm(data))
        setSaved(JSON.stringify(toForm(data)))
      })
      .catch((err) => setError(err.message || 'Failed to load settings'))
  }, [])

  const isDirty = form && JSON.stringify(form) !== saved

  const setField = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  const setRule = (index, field, value) =>
    setForm((current) => ({
      ...current,
      deductionRules: current.deductionRules.map((rule, i) => (i === index ? { ...rule, [field]: value } : rule)),
    }))
  const addRule = () => setForm((current) => ({ ...current, deductionRules: [...current.deductionRules, { ...emptyRule }] }))
  const removeRule = (index) =>
    setForm((current) => ({ ...current, deductionRules: current.deductionRules.filter((_, i) => i !== index) }))

  const setAllowance = (type, value) =>
    setForm((current) => ({
      ...current,
      leaveAllowances: { ...current.leaveAllowances, [type]: value },
    }))

  const toggleDay = (day) =>
    setForm((current) => ({
      ...current,
      workingDays: current.workingDays.includes(day)
        ? current.workingDays.filter((value) => value !== day)
        : [...current.workingDays, day].sort(),
    }))

  const addHoliday = (event) => {
    event.preventDefault()
    if (!newHoliday.date || !newHoliday.name.trim()) return

    if (form.holidays.some((holiday) => holiday.date === newHoliday.date)) {
      toast.error(`There is already a holiday on ${formatDay(newHoliday.date)}`)
      return
    }

    setForm((current) => ({
      ...current,
      holidays: [...current.holidays, { date: newHoliday.date, name: newHoliday.name.trim() }].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    }))
    setNewHoliday({ date: '', name: '' })
  }

  const removeHoliday = (date) =>
    setForm((current) => ({
      ...current,
      holidays: current.holidays.filter((holiday) => holiday.date !== date),
    }))

  // Saving goes through the <form>'s submit, so the browser checks
  // min / max / step on the allowance boxes first.
  const handleSave = async (event) => {
    event?.preventDefault()

    if (form.workingDays.length === 0) {
      setError('Choose at least one working day before saving.')
      return
    }

    const formElement = document.getElementById('settings-form')
    if (formElement && !formElement.reportValidity()) {
      return
    }

    try {
      setSaving(true)
      setError('')

      const { data, message } = await updateSettings({
        leaveAllowances: Object.fromEntries(
          Object.entries(form.leaveAllowances).map(([type, value]) => [type, value === '' ? null : Number(value)]),
        ),
        overBalancePolicy: form.overBalancePolicy,
        leaveApprovalMode: form.leaveApprovalMode,
        currency: form.currency,
        numberLocale: form.numberLocale,
        deductionRules: form.deductionRules.map(ruleFromForm),
        workingDays: form.workingDays,
        holidays: form.holidays,
      })

      setMoneyFormat(data) // amounts everywhere follow the new currency
      setForm(toForm(data))
      setSaved(JSON.stringify(toForm(data)))
      toast.success(message || 'Settings saved')
    } catch (err) {
      setError(err.message || 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  if (!form) {
    return (
      <div className="settings-page">
        <PageHeader title="Settings" description="Leave rules, money and payroll deductions for the whole company." />
        {error ? <div className="ui-alert ui-alert-error" role="alert">{error}</div> : <p className="ui-loading">Loading settings…</p>}
      </div>
    )
  }

  const thisYear = new Date().getFullYear()
  const upcomingCount = form.holidays.filter((holiday) => holiday.date.startsWith(String(thisYear))).length

  return (
    <div className="settings-page">
      <PageHeader
        title="Settings"
        description="Leave rules, money and payroll deductions for the whole company. New requests use these immediately."
        action={
          <Button
            type="submit"
            form="settings-form"
            loading={saving}
            disabled={!isDirty || saving || form.workingDays.length === 0}
          >
            {isDirty ? 'Save changes' : 'Saved'}
          </Button>
        }
      />

      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      <form id="settings-form" onSubmit={handleSave}>
      {/* Leave allowances */}
      <section className="ui-card settings-section" aria-labelledby="settings-allowances">
        <header className="settings-section-header">
          <h2 id="settings-allowances">Leave allowance per year</h2>
          <p>Working days each employee can take per leave type. Leave the box empty for no limit.</p>
        </header>

        <div className="settings-allowances">
          {LEAVE_TYPES.map((type) => (
            <div className="form-group" key={type}>
              <label htmlFor={`allowance-${type}`}>{type}</label>
              <div className="settings-input-suffix">
                <input
                  id={`allowance-${type}`}
                  type="number"
                  min="0"
                  max="365"
                  step="1"
                  inputMode="numeric"
                  placeholder="No limit"
                  value={form.leaveAllowances[type]}
                  onChange={(event) => setAllowance(type, event.target.value)}
                />
                <span aria-hidden="true">days</span>
              </div>
            </div>
          ))}
        </div>

        <fieldset className="settings-policy">
          <legend>When a request goes over the balance</legend>
          {OVER_BALANCE_POLICIES.map((policy) => (
            <label key={policy.value} className="settings-policy-option">
              <input
                type="radio"
                name="overBalancePolicy"
                value={policy.value}
                checked={form.overBalancePolicy === policy.value}
                onChange={() => setForm((current) => ({ ...current, overBalancePolicy: policy.value }))}
              />
              <span>
                <strong>{policy.label}</strong>
                <small>{policy.hint}</small>
              </span>
            </label>
          ))}
          <p className="form-hint">Changing this never touches leave that is already approved.</p>
        </fieldset>

        <fieldset className="settings-policy">
          <legend>Who approves leave</legend>
          {LEAVE_APPROVAL_MODES.map((mode) => (
            <label key={mode.value} className="settings-policy-option">
              <input
                type="radio"
                name="leaveApprovalMode"
                value={mode.value}
                checked={form.leaveApprovalMode === mode.value}
                onChange={() => setForm((current) => ({ ...current, leaveApprovalMode: mode.value }))}
              />
              <span>
                <strong>{mode.label}</strong>
                <small>{mode.hint}</small>
              </span>
            </label>
          ))}
          <p className="form-hint">
            Reporting lines come from each employee’s Manager field. An admin’s approval is always final.
          </p>
        </fieldset>
      </section>

      {/* Working days */}
      <section className="ui-card settings-section" aria-labelledby="settings-week">
        <header className="settings-section-header">
          <h2 id="settings-week">Working week</h2>
          <p>Leave is only counted on these days. Other days show as days off in the calendar.</p>
        </header>

        <fieldset className="settings-weekdays">
          <legend className="visually-hidden">Working days</legend>
          {WEEKDAYS.map((day) => (
            <label key={day.value} className="settings-day">
              <input
                type="checkbox"
                checked={form.workingDays.includes(day.value)}
                onChange={() => toggleDay(day.value)}
              />
              <span>{day.label}</span>
            </label>
          ))}
        </fieldset>
        {form.workingDays.length === 0 && (
          <p className="form-hint settings-error" role="alert">Choose at least one working day.</p>
        )}
      </section>

      {/* Money */}
      <section className="ui-card settings-section" aria-labelledby="settings-money">
        <header className="settings-section-header">
          <h2 id="settings-money">Money</h2>
          <p>How amounts are written everywhere: salaries, payslips, assets and reports. Changing it doesn’t convert any amount.</p>
        </header>

        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="settings-currency">Currency</label>
            <select id="settings-currency" value={form.currency} onChange={setField('currency')}>
              {Object.entries(CURRENCIES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="settings-locale">Number format</label>
            <select id="settings-locale" value={form.numberLocale} onChange={setField('numberLocale')}>
              {Object.entries(NUMBER_LOCALES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </div>
        </div>
        <p className="form-hint">Example: <strong>{example(form.currency, form.numberLocale)}</strong></p>
      </section>

      {/* Payroll deductions */}
      <section className="ui-card settings-section" aria-labelledby="settings-deductions">
        <header className="settings-section-header">
          <h2 id="settings-deductions">Payroll deductions</h2>
          <p>
            Taken from everyone’s pay each month, on top of each person’s own regular deductions; e.g. Provident Fund,
            12% of basic, at most {formatMoney(1800)} a month. Percentages are of the pay actually earned that month.
            Saving recalculates every payslip that isn’t processed yet.
          </p>
        </header>

        {form.deductionRules.length === 0 ? (
          <p className="form-hint">No company deductions. Payslips use each person’s regular deductions only.</p>
        ) : (
          <ul className="settings-rules">
            {form.deductionRules.map((rule, index) => (
              <li key={index} className="settings-rule">
                <div className="form-group">
                  <label htmlFor={`rule-name-${index}`}>Name</label>
                  <input id={`rule-name-${index}`} value={rule.name} maxLength={60} required placeholder="e.g. Provident Fund" onChange={(event) => setRule(index, 'name', event.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor={`rule-how-${index}`}>Worked out as</label>
                  <select id={`rule-how-${index}`} value={rule.how} onChange={(event) => setRule(index, 'how', event.target.value)}>
                    {RULE_KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor={`rule-value-${index}`}>{rule.how === 'fixed' ? 'Amount / month' : 'Percent'}</label>
                  <input
                    id={`rule-value-${index}`}
                    type="number"
                    min={rule.how === 'fixed' ? 1 : 0.01}
                    max={rule.how === 'fixed' ? undefined : 100}
                    step={rule.how === 'fixed' ? 1 : 0.01}
                    inputMode="decimal"
                    required
                    value={rule.value}
                    onChange={(event) => setRule(index, 'value', event.target.value)}
                  />
                </div>
                {rule.how !== 'fixed' && (
                  <div className="form-group">
                    <label htmlFor={`rule-cap-${index}`}>At most / month</label>
                    <input id={`rule-cap-${index}`} type="number" min="1" step="1" placeholder="No maximum" value={rule.cap} onChange={(event) => setRule(index, 'cap', event.target.value)} />
                  </div>
                )}
                <label className="settings-rule-toggle">
                  <input type="checkbox" checked={rule.enabled} onChange={(event) => setRule(index, 'enabled', event.target.checked)} />
                  <span>On</span>
                </label>
                <Button variant="ghost" size="small" onClick={() => removeRule(index)} aria-label={`Remove ${rule.name || 'this deduction'}`} icon={<Trash2 size={14} aria-hidden="true" />}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        {form.deductionRules.length < 10 && (
          <Button variant="secondary" size="small" onClick={addRule} icon={<Plus size={14} aria-hidden="true" />}>
            Add deduction
          </Button>
        )}
      </section>
      </form>

      {/* Holidays */}
      <section className="ui-card settings-section" aria-labelledby="settings-holidays">
        <header className="settings-section-header">
          <h2 id="settings-holidays">Company holidays</h2>
          <p>
            Not counted as leave days. {upcomingCount > 0 && `${upcomingCount} in ${thisYear}.`}
          </p>
        </header>

        <form className="settings-holiday-form" onSubmit={addHoliday}>
          <div className="form-group">
            <label htmlFor="holiday-date">Date</label>
            <input
              id="holiday-date"
              type="date"
              value={newHoliday.date}
              onChange={(event) => setNewHoliday((current) => ({ ...current, date: event.target.value }))}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="holiday-name">Name</label>
            <input
              id="holiday-name"
              type="text"
              placeholder="e.g. Diwali"
              value={newHoliday.name}
              onChange={(event) => setNewHoliday((current) => ({ ...current, name: event.target.value }))}
              required
            />
          </div>
          <Button type="submit" variant="secondary" icon={<Plus size={16} aria-hidden="true" />}>
            Add holiday
          </Button>
        </form>

        {form.holidays.length === 0 ? (
          <p className="leave-muted">No holidays added yet.</p>
        ) : (
          <ul className="settings-holidays">
            {form.holidays.map((holiday) => (
              <li key={holiday.date}>
                <time dateTime={holiday.date}>
                  {new Date(`${holiday.date}T00:00:00Z`).toLocaleDateString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </time>
                <span>{holiday.name}</span>
                <Button
                  variant="ghost"
                  size="small"
                  onClick={() => removeHoliday(holiday.date)}
                  aria-label={`Remove ${holiday.name}`}
                  icon={<Trash2 size={14} aria-hidden="true" />}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isDirty && (
        <div className="settings-savebar" role="status">
          <span>You have unsaved changes.</span>
          <Button
            type="submit"
            form="settings-form"
            loading={saving}
            disabled={saving || form.workingDays.length === 0}
          >
            Save changes
          </Button>
        </div>
      )}
    </div>
  )
}

export default Settings
