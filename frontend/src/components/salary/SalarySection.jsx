import { useCallback, useEffect, useState } from 'react'
import { Banknote, TrendingDown, TrendingUp } from 'lucide-react'

import Badge from '../common/Badge'
import Button from '../common/Button'
import { useConfirm, useToast } from '../common/feedbackContext'
import SalaryFormModal from './SalaryFormModal'
import { deleteSalary, getSalaryHistory } from '../../services/salaryService'
import { formatMoney } from '../../utils/money'
import { monthName, monthlyNet, percentText } from '../../utils/salary'

/*
 * Salary: the current pay and the history of changes, newest first.
 * On an employee's profile (admins: Revise / Delete) and, read-only,
 * in My space for the person themselves.
 */
function SalarySection({ employeeId, employeeName, canEdit = false, title = 'Salary', refreshKey = 0, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()

  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let ignore = false
    getSalaryHistory(employeeId)
      .then((result) => {
        if (!ignore) {
          setData(result)
          setError('')
        }
      })
      .catch((err) => !ignore && setError(err.message || 'Could not load the salary'))
    return () => {
      ignore = true
    }
  }, [employeeId, refreshKey, reload])

  const changed = useCallback(() => {
    setReload((value) => value + 1)
    onChanged?.()
  }, [onChanged])

  const remove = async (entry) => {
    const ok = await confirm({
      title: `Delete the ${entry.reason.toLowerCase()} entry from ${monthName(entry.effectiveMonth)}?`,
      message: 'No payslip has been made from it yet, so it can still be removed. This can’t be undone.',
      confirmLabel: 'Delete entry',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await deleteSalary(entry._id)
      toast.success('Salary entry deleted')
      changed()
    } catch (err) {
      toast.error(err.message || 'Could not delete the entry')
    }
  }

  const current = data?.current
  const headingId = `salary-${employeeId}`

  return (
    <section className="p360-section" aria-labelledby={headingId}>
      <header className="p360-section-header">
        <h2 id={headingId}>
          <Banknote size={16} aria-hidden="true" />
          {title}
          {data && <span className="p360-count">{data.history.length}</span>}
        </h2>
        {canEdit && data && (
          <Button size="small" variant="secondary" onClick={() => setEditing(true)}>
            {data.history.length === 0 ? 'Set salary' : 'Revise salary'}
          </Button>
        )}
      </header>

      {error && <p className="p360-empty">{error}</p>}
      {!data && !error && <p className="p360-empty">Loading…</p>}

      {data && !current && (
        <p className="p360-empty">
          {data.history.length > 0
            ? `The first salary starts in ${monthName(data.history.at(-1).effectiveMonth, { long: true })}.`
            : canEdit
              ? 'No salary yet. Set one so payroll can include them.'
              : 'No salary has been set yet.'}
        </p>
      )}

      {current && (
        <dl className="salary-current">
          <div>
            <dt>Basic</dt>
            <dd>{formatMoney(current.basic)}</dd>
          </div>
          <div>
            <dt>Allowances</dt>
            <dd>{formatMoney(current.allowances)}</dd>
          </div>
          <div>
            <dt>Regular deductions</dt>
            <dd>− {formatMoney(current.deductions)}</dd>
          </div>
          <div className="salary-current-net">
            <dt>Monthly take-home</dt>
            <dd>{formatMoney(monthlyNet(current))}</dd>
          </div>
          <p className="salary-current-note">
            {formatMoney((current.basic + current.allowances) * 12)} a year before deductions · since {monthName(current.effectiveMonth)}
          </p>
        </dl>
      )}

      {data?.history.length > 0 && (
        <ol className="salary-timeline" aria-label="Salary changes, newest first">
          {data.history.map((entry) => {
            const up = entry.change && entry.change.netDiff > 0
            const down = entry.change && entry.change.netDiff < 0
            return (
              <li key={entry._id} className={`salary-entry${entry.corrected ? ' is-corrected' : ''}`}>
                <div className="salary-entry-when">
                  <strong>{monthName(entry.effectiveMonth)}</strong>
                  <Badge>{entry.reason}</Badge>
                  {entry.current && <Badge variant="success">Current</Badge>}
                  {entry.upcoming && <Badge variant="info">Upcoming</Badge>}
                  {entry.corrected && <Badge variant="warning">Corrected</Badge>}
                </div>
                <div className="salary-entry-amounts">
                  {entry.change ? (
                    <>
                      {formatMoney(entry.change.basicBefore)} → <strong>{formatMoney(entry.basic)}</strong> basic
                      {entry.change.percent !== null && (
                        <span className={`salary-change${up ? ' is-up' : down ? ' is-down' : ''}`}>
                          {up && <TrendingUp size={14} aria-hidden="true" />}
                          {down && <TrendingDown size={14} aria-hidden="true" />}
                          {percentText(entry.change.percent)} take-home
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <strong>{formatMoney(entry.basic)}</strong> basic + {formatMoney(entry.allowances)} allowances
                    </>
                  )}
                </div>
                {(entry.note || canEdit) && (
                  <div className="salary-entry-meta">
                    {entry.note && <span>{entry.note}</span>}
                    {canEdit && <span>by {entry.createdBy}</span>}
                    {canEdit && entry.deletable && (
                      <Button size="small" variant="ghost" onClick={() => remove(entry)} aria-label={`Delete the ${entry.reason} entry from ${monthName(entry.effectiveMonth)}`}>
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {editing && (
        <SalaryFormModal employeeId={employeeId} employeeName={employeeName} onClose={() => setEditing(false)} onSaved={changed} />
      )}
    </section>
  )
}

export default SalarySection
