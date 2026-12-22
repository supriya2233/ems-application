import { useEffect, useId, useState } from 'react'
import { Banknote } from 'lucide-react'

import Button from '../common/Button'
import Modal from '../common/Modal'
import { useToast } from '../common/feedbackContext'
import { createSalary, getSalaryHistory } from '../../services/salaryService'
import { formatMoney } from '../../utils/money'
import { SALARY_REASONS, monthName, monthlyNet, percentText } from '../../utils/salary'

/*
 * "Set salary" / "Revise salary" for one person (admins).
 * Loads their history first, so the month picker only offers months a
 * change may start in (after the last paid month, from joining, up to
 * 12 months ahead) and the reason defaults sensibly.
 * The server checks everything again; its message is shown as is.
 */
function SalaryFormModal({ employeeId, employeeName, onClose, onSaved }) {
  const toast = useToast()
  const id = useId()

  const [info, setInfo] = useState(null)
  const [values, setValues] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let ignore = false
    getSalaryHistory(employeeId)
      .then((data) => {
        if (ignore) return
        setInfo(data)
        const current = data.current
        setValues({
          effectiveMonth: data.allowedMonths.from,
          reason: data.history.length === 0 ? 'Joining' : 'Increment',
          basic: current ? String(current.basic) : '',
          allowances: current ? String(current.allowances) : '',
          deductions: current ? String(current.deductions) : '',
          note: '',
        })
      })
      .catch((err) => !ignore && setError(err.message || 'Could not load the salary history'))
    return () => {
      ignore = true
    }
  }, [employeeId])

  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }))

  // What's in force in the chosen month right now, to compare against.
  const before = info && values
    ? info.history.find((entry) => entry.effectiveMonth <= values.effectiveMonth && !entry.corrected) ?? null
    : null
  const entry = values && {
    basic: Number(values.basic || 0),
    allowances: Number(values.allowances || 0),
    deductions: Number(values.deductions || 0),
  }
  const net = monthlyNet(entry)
  const beforeNet = monthlyNet(before)
  const percent = before && beforeNet > 0 ? Math.round(((net - beforeNet) / beforeNet) * 1000) / 10 : null
  const sameMonth = info?.history.some((item) => item.effectiveMonth === values?.effectiveMonth)
  const reasons = info?.history.length === 0 ? ['Joining'] : SALARY_REASONS.filter((reason) => reason !== 'Joining')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await createSalary({ employeeId, ...values })
      toast.success(result.message || 'Salary saved')
      onSaved(result.data)
      onClose()
    } catch (err) {
      setError(err.message || 'Could not save the salary')
      setSaving(false)
    }
  }

  const name = employeeName || info?.name || employeeId
  const title = info?.history.length === 0 ? `Set ${name}’s salary` : `Revise ${name}’s salary`

  return (
    <Modal title={title} onClose={() => !saving && onClose()}>
      {!values ? (
        error ? <div className="ui-alert ui-alert-error" role="alert">{error}</div> : <p className="ui-loading">Loading…</p>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

          <p className="form-hint salary-form-intro">
            Monthly whole amounts in the company currency. A change starts on the 1st of the month you choose; unpaid payslips
            from then on are recalculated. Paid months never change.
            {info.lastProcessedMonth && ` The last paid month is ${monthName(info.lastProcessedMonth, { long: true })}.`}
          </p>

          <div className="form-grid">
            <div className="form-group">
              <label htmlFor={`${id}-month`}>Starts from</label>
              <input
                id={`${id}-month`}
                type="month"
                min={info.allowedMonths.from}
                max={info.allowedMonths.to}
                value={values.effectiveMonth}
                onChange={set('effectiveMonth')}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor={`${id}-reason`}>Reason</label>
              <select id={`${id}-reason`} value={values.reason} onChange={set('reason')}>
                {reasons.map((reason) => <option key={reason}>{reason}</option>)}
              </select>
              {sameMonth && values.reason !== 'Correction' && (
                <p className="form-hint">There is already an entry from {monthName(values.effectiveMonth)}: choose Correction to replace it.</p>
              )}
            </div>

            {[
              ['basic', 'Basic / month', true],
              ['allowances', 'Allowances / month', false],
              ['deductions', 'Regular deductions / month', false],
            ].map(([field, label, required]) => (
              <div className="form-group" key={field}>
                <label htmlFor={`${id}-${field}`}>{label}</label>
                <input
                  id={`${id}-${field}`}
                  type="number"
                  min={required ? 1 : 0}
                  step="1"
                  inputMode="numeric"
                  value={values[field]}
                  onChange={set(field)}
                  placeholder={required ? 'e.g. 60000' : '0'}
                  required={required}
                />
                {field === 'deductions' && <p className="form-hint">Tax, PF and similar. Loss of pay is worked out per month.</p>}
              </div>
            ))}

            <div className="form-group">
              <span className="form-label">Monthly take-home</span>
              <p className="form-static salary-form-net">
                <strong>{formatMoney(net)}</strong>
                {before && (
                  <span className="form-hint">
                    {' '}was {formatMoney(beforeNet)}{percent !== null && ` (${percentText(percent)})`}
                  </span>
                )}
              </p>
            </div>

            <div className="form-group form-group-full">
              <label htmlFor={`${id}-note`}>Note (optional)</label>
              <input id={`${id}-note`} value={values.note} onChange={set('note')} maxLength={300} placeholder="e.g. Annual review 2027" />
            </div>
          </div>

          <div className="modal-actions">
            <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={!values.basic} icon={<Banknote size={16} aria-hidden="true" />}>
              Save salary
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

export default SalaryFormModal
