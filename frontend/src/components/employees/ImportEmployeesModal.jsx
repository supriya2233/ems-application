import { useId, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileUp, XCircle } from 'lucide-react'

import Button from '../common/Button'
import Modal from '../common/Modal'
import { useToast } from '../common/feedbackContext'
import { importEmployees, previewEmployeeImport } from '../../services/employeeService'
import { EMPLOYEE_TEMPLATE_ROWS, downloadCsv } from '../../utils/csv'

const MAX_BYTES = 900_000

/*
 * Import employees from a CSV file (admins).
 *
 *   1. Choose a file → the server checks every row and saves nothing.
 *   2. The report shows each row: ready, warning, or what's wrong.
 *   3. Only a file with no errors can be imported, and then all of it
 *      is saved at once. Fix the file and choose it again otherwise.
 */
function ImportEmployeesModal({ onClose, onImported }) {
  const toast = useToast()
  const inputId = useId()
  const inputRef = useRef(null)

  const [file, setFile] = useState(null) // { name, text }
  const [report, setReport] = useState(null)
  const [problem, setProblem] = useState('')
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [onlyProblems, setOnlyProblems] = useState(true)

  const busy = checking || saving

  const chooseFile = async (event) => {
    const chosen = event.target.files?.[0]
    event.target.value = '' // choosing the same (fixed) file again still triggers a check
    if (!chosen) return

    setReport(null)
    setProblem('')
    if (!/\.csv$/i.test(chosen.name)) {
      setProblem(`"${chosen.name}" isn't a CSV file. In Excel or Google Sheets, use Save as / Download → CSV.`)
      return
    }
    if (chosen.size > MAX_BYTES) {
      setProblem('That file is too large. Import at most 500 people at a time.')
      return
    }

    setChecking(true)
    try {
      const text = await chosen.text()
      setFile({ name: chosen.name, text })
      const result = await previewEmployeeImport(text)
      setReport(result)
      setOnlyProblems(result.summary.withErrors > 0)
    } catch (err) {
      setProblem(err.message || 'Could not check the file')
    } finally {
      setChecking(false)
    }
  }

  const runImport = async () => {
    setSaving(true)
    setProblem('')
    try {
      const result = await importEmployees(file.text)
      toast.success(`Imported ${result.imported} ${result.imported === 1 ? 'employee' : 'employees'} (${result.firstId}${result.imported > 1 ? ` to ${result.lastId}` : ''})`)
      onImported()
      onClose()
    } catch (err) {
      // Something changed since the preview (e.g. an email was added meanwhile).
      if (err.data) setReport(err.data)
      setProblem(err.message || 'Could not import the file')
    } finally {
      setSaving(false)
    }
  }

  const summary = report?.summary
  const rows = report ? (onlyProblems ? report.rows.filter((row) => row.errors.length || row.warnings.length) : report.rows) : []

  return (
    <Modal
      title="Import employees from CSV"
      size="lg"
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={runImport} loading={saving} disabled={!summary?.ready || checking}>
            {summary?.ready ? `Import ${summary.total} ${summary.total === 1 ? 'person' : 'people'}` : 'Import'}
          </Button>
        </>
      }
    >
      <div className="import-intro">
        <p>
          One row per person, with the headings <strong>name, email, role, department, joiningDate</strong> (required) and{' '}
          <strong>phone, employmentType, manager</strong> (optional). Everyone is added as Active with a new employee ID.
          Nothing is saved until every row is valid.
        </p>
        <Button
          size="small"
          variant="ghost"
          icon={<Download size={15} aria-hidden="true" />}
          onClick={() => downloadCsv('ems-employees-template.csv', EMPLOYEE_TEMPLATE_ROWS)}
        >
          Download template
        </Button>
      </div>

      <div className="import-picker">
        <input ref={inputRef} id={inputId} type="file" accept=".csv,text/csv" className="visually-hidden" onChange={chooseFile} disabled={busy} />
        <Button variant="secondary" icon={<FileUp size={16} aria-hidden="true" />} onClick={() => inputRef.current?.click()} loading={checking}>
          {file ? 'Choose another file' : 'Choose CSV file'}
        </Button>
        <span className="import-file-name" aria-live="polite">
          {checking ? `Checking ${file?.name || 'the file'}…` : file ? file.name : 'No file chosen'}
        </span>
      </div>

      {problem && <div className="ui-alert ui-alert-error" role="alert">{problem}</div>}

      {summary && (
        <div className="import-report" aria-live="polite">
          <div className={`ui-alert ${summary.ready ? 'ui-alert-success' : 'ui-alert-error'}`} role={summary.ready ? 'status' : 'alert'}>
            {summary.message}
          </div>

          {report.ignoredColumns.length > 0 && (
            <p className="form-hint">
              Not imported (unknown or set by EMS): {report.ignoredColumns.join(', ')}.
            </p>
          )}

          {report.rows.length > 0 && (
            <>
              <div className="import-report-bar">
                <span>
                  {summary.total} {summary.total === 1 ? 'row' : 'rows'}: {summary.total - summary.withErrors} ready
                  {summary.withErrors > 0 && `, ${summary.withErrors} with errors`}
                  {summary.withWarnings > 0 && `, ${summary.withWarnings} with warnings`}
                </span>
                {(summary.withErrors > 0 || summary.withWarnings > 0) && (
                  <label className="import-toggle">
                    <input type="checkbox" checked={onlyProblems} onChange={(event) => setOnlyProblems(event.target.checked)} />
                    Only rows that need attention
                  </label>
                )}
              </div>

              <div className="ui-table-wrap import-table">
                <table className="ui-table">
                  <caption className="visually-hidden">Rows in {file?.name}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Line</th>
                      <th scope="col">Person</th>
                      <th scope="col">Department</th>
                      <th scope="col">Joining</th>
                      <th scope="col">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.line}>
                        <td>{row.line}</td>
                        <td>
                          <div className="table-primary">{row.values.name || '—'}</div>
                          <div className="table-secondary">{row.values.email || '—'}</div>
                        </td>
                        <td>{row.values.department || '—'}</td>
                        <td>{row.values.joiningDate || '—'}</td>
                        <td>
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="import-ok"><CheckCircle2 size={15} aria-hidden="true" /> Ready</span>
                          )}
                          <ul className="import-issues">
                            {row.errors.map((message) => (
                              <li key={message} className="import-error"><XCircle size={14} aria-hidden="true" /> {message}</li>
                            ))}
                            {row.warnings.map((message) => (
                              <li key={message} className="import-warning"><AlertTriangle size={14} aria-hidden="true" /> {message}</li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

export default ImportEmployeesModal
