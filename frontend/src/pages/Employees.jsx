import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, FileUp, LayoutGrid, List, Network, Plus, Users } from 'lucide-react'

import Badge from '../components/common/Badge'
import Button from '../components/common/Button'
import DataTable from '../components/common/DataTable'
import EmptyState from '../components/common/EmptyState'
import Modal from '../components/common/Modal'
import PageHeader from '../components/common/PageHeader'
import SearchBar from '../components/common/SearchBar'
import { useConfirm, useToast } from '../components/common/feedbackContext'
import { useLiveRefresh } from '../components/live/liveEventsContext'
import { getDepartments } from '../services/departmentService'
import {
  archiveEmployee,
  createEmployee,
  deleteEmployee,
  getEmployees,
  updateEmployee,
} from '../services/employeeService'
import { useAuth } from '../components/auth/authContext'
import ImportEmployeesModal from '../components/employees/ImportEmployeesModal'
import { EMPLOYEE_CSV_HEADINGS, downloadCsv, employeeCsvRow } from '../utils/csv'
import { getAvatarColor, getInitials } from '../utils/avatar'
import { todayKey } from '../utils/leave'
import { buildReportingTree } from '../utils/orgChart'

const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern']

// Status filter chips: [value, label]. "All" first.
const STATUS_FILTERS = [
  ['all', 'All'],
  ['Active', 'Active'],
  ['On Leave', 'On leave'],
  ['Onboarding', 'Onboarding'],
  ['Inactive', 'Inactive'],
]

const VIEWS = [
  ['list', 'List', List],
  ['card', 'Cards', LayoutGrid],
  ['org', 'Org chart', Network],
]

const VIEW_KEY = 'ems.employees.view'

const emptyEmployee = {
  name: '',
  role: '',
  department: '',
  email: '',
  phone: '',
  employmentType: 'Full-time',
}

const initialsOf = (employee) => employee.initials || getInitials(employee.name)

function Avatar({ employee, size = 'md' }) {
  return (
    <span
      className={`person-avatar person-avatar-${size}`}
      style={{ background: getAvatarColor(employee.name) }}
      aria-hidden="true"
    >
      {initialsOf(employee)}
    </span>
  )
}

/* One department's people, nested under their managers. */
function OrgTree({ people, showDepartment }) {
  const { roots, reportsOf } = buildReportingTree(people)

  const renderPerson = (employee) => {
    const reports = reportsOf.get(employee._id)
    return (
      <li key={employee._id}>
        <div className="org-person">
          <Avatar employee={employee} size="sm" />
          <span>
            <Link className="person-link" to={`/employees/${employee.employeeId}`}>
              {employee.name}
            </Link>
            <small>
              {employee.role}
              {employee.department && showDepartment ? ` · ${employee.department}` : ''}
              {reports.length > 0 ? ` · ${reports.length} direct ${reports.length === 1 ? 'report' : 'reports'}` : ''}
            </small>
          </span>
        </div>
        {reports.length > 0 && (
          <ul className="org-reports" aria-label={`Reports to ${employee.name}`}>
            {reports.map(renderPerson)}
          </ul>
        )}
      </li>
    )
  }

  return <ul>{roots.map(renderPerson)}</ul>
}

function Employees() {
  const toast = useToast()
  const confirm = useConfirm()
  const canEdit = useAuth().can('employees.write')

  const [employees, setEmployees] = useState([])
  const [departmentNames, setDepartmentNames] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [status, setStatus] = useState('all')
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || 'list')
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('All')

  // form: null (closed) or { mode: 'add' | 'edit', values }
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  // Bumped after an import: this tab's own live events don't refresh it.
  const [reloadKey, setReloadKey] = useState(0)
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      if (canEdit) setForm({ mode: 'add', values: emptyEmployee })
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams, canEdit])

  // Another tab adding or editing someone reloads the list.
  const refreshKey = useLiveRefresh(['employees', 'departments'])

  useEffect(() => {
    let ignore = false

    Promise.all([getEmployees(), getDepartments().catch(() => [])])
      .then(([employeeList, departmentList]) => {
        if (ignore) return
        setEmployees(employeeList)
        setDepartmentNames(departmentList.map((department) => department.name).sort())
        setError('')
      })
      .catch(() => {
        if (!ignore) setError('Failed to load employees from the server.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })

    return () => {
      ignore = true
    }
  }, [refreshKey, reloadKey])

  const changeView = (next) => {
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  /* ---------------- Filters ---------------- */

  const counts = useMemo(() => {
    const result = { all: employees.length }
    for (const employee of employees) result[employee.status] = (result[employee.status] || 0) + 1
    return result
  }, [employees])

  const departmentOptions = useMemo(
    () => [...new Set(employees.map((employee) => employee.department).filter(Boolean))].sort(),
    [employees],
  )

  const filtered = useMemo(() => {
    const text = search.trim().toLowerCase()
    return employees.filter((employee) => {
      const matchesSearch =
        !text ||
        [employee.name, employee.role, employee.department, employee.email, employee.employeeId].some((field) =>
          String(field || '').toLowerCase().includes(text),
        )
      const matchesDepartment = departmentFilter === 'All' || employee.department === departmentFilter
      const matchesStatus = status === 'all' || employee.status === status
      return matchesSearch && matchesDepartment && matchesStatus
    })
  }, [employees, search, departmentFilter, status])

  const isFiltered = Boolean(search) || departmentFilter !== 'All' || status !== 'all'

  /* ---------------- Org chart ---------------- */

  // One column per department (from the Departments page), plus one
  // for people whose department doesn't exist there any more.
  // Top of the chart: people who manage others and report to no one
  // in the list (built from each employee's manager field).
  const orgLeaders = useMemo(() => {
    const { roots, reportsOf } = buildReportingTree(filtered)
    return roots.filter((employee) => reportsOf.get(employee._id).length > 0)
  }, [filtered])

  const orgColumns = useMemo(() => {
    const known = new Set(departmentNames)
    const columns = departmentNames.map((name) => ({
      name,
      people: filtered.filter((employee) => employee.department === name),
    }))
    const unmatched = filtered.filter((employee) => !known.has(employee.department))
    if (unmatched.length > 0) {
      columns.push({ name: 'Not in a department', people: unmatched, warning: true })
    }
    return columns
  }, [departmentNames, filtered])

  /* ---------------- Actions ---------------- */

  const openAdd = () => setForm({ mode: 'add', values: { ...emptyEmployee } })
  const openEdit = (employee) => setForm({ mode: 'edit', values: { ...employee, phone: employee.phone || '' } })
  const closeForm = () => !saving && setForm(null)

  const setField = (field) => (event) => {
    const { value } = event.target
    setForm((current) => ({ ...current, values: { ...current.values, [field]: value } }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)

    try {
      if (form.mode === 'add') {
        const created = await createEmployee({
          // The server assigns the next free ID (EMP004, EMP005, ...)
          ...form.values,
          initials: getInitials(form.values.name),
          status: 'Active',
          joiningDate: todayKey(),
          manager: 'Administrator',
        })
        setEmployees((current) => [created, ...current])
        toast.success(`${created.name} added as ${created.employeeId}`)
      } else {
        // Status isn't sent: it follows onboarding, leave and offboarding
        // (or Archive), and the server ignores it anyway.
        // eslint-disable-next-line no-unused-vars
        const { status: _status, ...changes } = form.values
        const updated = await updateEmployee(form.values._id, changes)
        setEmployees((current) => current.map((employee) => (employee._id === updated._id ? updated : employee)))
        toast.success(`${updated.name} updated`)
      }
      setForm(null)
    } catch (err) {
      toast.error(err.message || 'Could not save the employee')
    } finally {
      setSaving(false)
    }
  }

  /*
   * Delete only works for a record with no history (added by
   * mistake). Anyone with leave, payslips, assets... is archived
   * instead, so the server answers HAS_HISTORY and we offer that.
   */
  const handleDelete = async (employee) => {
    const ok = await confirm({
      title: `Delete ${employee.name}?`,
      message: 'Only a record with no history (added by mistake) can be deleted. To record someone leaving, use Start offboarding on their profile instead.',
      confirmLabel: 'Delete employee',
      tone: 'danger',
    })
    if (!ok) return

    try {
      await deleteEmployee(employee._id)
      setEmployees((current) => current.filter((item) => item._id !== employee._id))
      toast.success('Employee deleted')
    } catch (err) {
      if (err.code !== 'HAS_HISTORY') {
        toast.error(err.message || 'Could not delete the employee')
        return
      }
      const archive = await confirm({
        title: `Archive ${employee.name} instead?`,
        message: `${err.message} Their login, if any, is switched off. You can restore them from their profile.`,
        confirmLabel: 'Archive',
      })
      if (!archive) return
      try {
        const archived = await archiveEmployee(employee._id)
        setEmployees((current) => current.map((item) => (item._id === archived._id ? archived : item)))
        toast.success(`${archived.name} archived`)
      } catch (archiveError) {
        toast.error(archiveError.message || 'Could not archive the employee')
      }
    }
  }

  const actions = (employee) => canEdit && (
    <div className="table-actions">
      <Button size="small" variant="secondary" onClick={() => openEdit(employee)} aria-label={`Edit ${employee.name}`}>
        Edit
      </Button>
      <Button size="small" variant="ghost" onClick={() => handleDelete(employee)} aria-label={`Delete ${employee.name}`}>
        Delete
      </Button>
    </div>
  )

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      sortable: true,
      sortValue: (employee) => employee.name,
      render: (employee) => (
        <div className="person-cell">
          <Avatar employee={employee} />
          <div>
            <Link className="table-primary person-link" to={`/employees/${employee.employeeId}`}>
              {employee.name}
            </Link>
            <div className="table-secondary">{employee.employeeId} · {employee.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'role', label: 'Role', sortable: true },
    { key: 'department', label: 'Department', sortable: true },
    { key: 'employmentType', label: 'Employment', sortable: true },
    { key: 'status', label: 'Status', sortable: true, render: (employee) => <Badge>{employee.status}</Badge> },
    ...(canEdit ? [{ key: 'actions', label: 'Actions', render: actions }] : []),
  ]

  const emptyState = (
    <EmptyState
      icon={<Users size={20} aria-hidden="true" />}
      title={isFiltered ? 'No employees match' : 'No employees yet'}
      description={isFiltered ? 'Try a different search, department or status.' : 'Add your first employee to get started.'}
      action={!isFiltered && <Button onClick={openAdd}>Add employee</Button>}
    />
  )

  /* ---------------- Page ---------------- */

  const values = form?.values

  // Exactly the people on screen (search, status and department filters).
  const exportCsv = () => {
    const parts = ['ems-employees', status !== 'all' && status, departmentFilter !== 'All' && departmentFilter, todayKey()]
    const name = parts.filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-')
    downloadCsv(`${name}.csv`, [EMPLOYEE_CSV_HEADINGS, ...filtered.map(employeeCsvRow)])
    toast.success(`Downloaded ${filtered.length} ${filtered.length === 1 ? 'person' : 'people'}`)
  }

  return (
    <div className="employees-page">
      <PageHeader
        title="Employees"
        description="Everyone in the organisation. Open a name for their full profile: leave, payroll, assets, documents and history."
        action={
          <div className="page-header-actions">
            <Button
              variant="secondary"
              icon={<Download size={16} aria-hidden="true" />}
              onClick={exportCsv}
              disabled={loading || filtered.length === 0}
              title={isFiltered ? 'Download the people shown, as CSV' : 'Download everyone, as CSV'}
            >
              Download CSV
            </Button>
            {canEdit && (
              <>
                <Button variant="secondary" icon={<FileUp size={16} aria-hidden="true" />} onClick={() => setImporting(true)}>
                  Import CSV
                </Button>
                <Button icon={<Plus size={16} aria-hidden="true" />} onClick={openAdd}>
                  Add employee
                </Button>
              </>
            )}
          </div>
        }
      />

      {importing && (
        <ImportEmployeesModal onClose={() => setImporting(false)} onImported={() => setReloadKey((key) => key + 1)} />
      )}

      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      <section className="ui-card" aria-labelledby="employees-title">
        <div className="recruitment-panel-header">
          <div>
            <h2 id="employees-title">
              {loading ? 'People' : `${filtered.length} ${filtered.length === 1 ? 'person' : 'people'}`}
            </h2>
            <p>{isFiltered ? `Filtered from ${employees.length}` : 'Across all departments'}</p>
          </div>

          <div className="view-toggle" role="group" aria-label="Show employees as">
            {VIEWS.map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                className={view === value ? 'is-active' : ''}
                onClick={() => changeView(value)}
              >
                <Icon size={15} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-chips" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="filter-chip"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
            >
              {label}
              <span className="filter-chip-count">{counts[value] || 0}</span>
            </button>
          ))}
        </div>

        <div className="recruitment-toolbar">
          <SearchBar value={search} onChange={setSearch} placeholder="Search name, role, email or ID…" />
          <select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
          >
            <option value="All">All departments</option>
            {departmentOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>

        {view === 'list' && (
          <DataTable
            caption="Employees"
            columns={columns}
            data={filtered}
            loading={loading}
            emptyState={emptyState}
            pageSize={10}
          />
        )}

        {view === 'card' &&
          (loading ? (
            <p className="ui-loading">Loading employees…</p>
          ) : filtered.length === 0 ? (
            emptyState
          ) : (
            <ul className="person-card-grid">
              {filtered.map((employee) => (
                <li className="person-card" key={employee._id}>
                  <div className="person-card-top">
                    <Avatar employee={employee} size="lg" />
                    <Badge>{employee.status}</Badge>
                  </div>
                  <h3>
                    <Link className="person-link" to={`/employees/${employee.employeeId}`}>{employee.name}</Link>
                  </h3>
                  <p className="person-card-role">{employee.role}</p>
                  <dl className="person-card-details">
                    <div><dt>Department</dt><dd>{employee.department || '—'}</dd></div>
                    <div><dt>Employment</dt><dd>{employee.employmentType || '—'}</dd></div>
                    <div><dt>Email</dt><dd>{employee.email || '—'}</dd></div>
                  </dl>
                  {actions(employee)}
                </li>
              ))}
            </ul>
          ))}

        {view === 'org' &&
          (loading ? (
            <p className="ui-loading">Loading org chart…</p>
          ) : (
            <div className="org-chart-v2">
              <div className="org-root-v2">
                {orgLeaders.length > 0 ? (
                  <>
                    <strong>{orgLeaders.map((leader) => leader.name).join(', ')}</strong>
                    <span>
                      {orgLeaders.length === 1 ? orgLeaders[0].role || 'Leads the organisation' : 'Leadership'}
                    </span>
                  </>
                ) : (
                  <>
                    <strong>{filtered.length} {filtered.length === 1 ? 'person' : 'people'}</strong>
                    <span>No reporting lines set yet — add a manager on each profile</span>
                  </>
                )}
              </div>

              {orgColumns.length === 0 ? (
                emptyState
              ) : (
                <div className="org-columns">
                  {orgColumns.map((column) => (
                    <section
                      key={column.name}
                      className={`org-column-v2${column.warning ? ' org-column-warning' : ''}`}
                      aria-label={column.name}
                    >
                      <header>
                        <strong>{column.name}</strong>
                        <span>{column.people.length} {column.people.length === 1 ? 'person' : 'people'}</span>
                      </header>
                      {column.people.length === 0 ? (
                        <p className="org-empty">No one{isFiltered ? ' matches' : ' yet'}</p>
                      ) : (
                        <OrgTree people={column.people} showDepartment={column.warning} />
                      )}
                    </section>
                  ))}
                </div>
              )}
            </div>
          ))}
      </section>

      {form && (
        <Modal title={form.mode === 'add' ? 'Add employee' : `Edit ${values.name || 'employee'}`} onClose={closeForm}>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="employee-name">Full name</label>
                <input id="employee-name" value={values.name} onChange={setField('name')} required />
              </div>

              <div className="form-group">
                <label htmlFor="employee-role">Role</label>
                <input id="employee-role" value={values.role} onChange={setField('role')} required />
              </div>

              <div className="form-group">
                <label htmlFor="employee-department">Department</label>
                <select id="employee-department" value={values.department} onChange={setField('department')} required>
                  {form.mode === 'add' && <option value="">Choose a department</option>}
                  {form.mode === 'edit' && values.department && !departmentNames.includes(values.department) && (
                    <option value={values.department}>
                      {values.department} (not a department, please choose one)
                    </option>
                  )}
                  {departmentNames.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="employee-type">Employment type</label>
                <select id="employee-type" value={values.employmentType} onChange={setField('employmentType')}>
                  {EMPLOYMENT_TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="employee-email">Email</label>
                <input id="employee-email" type="email" value={values.email} onChange={setField('email')} required />
              </div>

              <div className="form-group">
                <label htmlFor="employee-phone">Phone</label>
                <input id="employee-phone" type="tel" value={values.phone} onChange={setField('phone')} required />
              </div>

              {form.mode === 'edit' && (
                <div className="form-group">
                  <span className="form-label">Status</span>
                  <p className="form-static">
                    <Badge>{values.status}</Badge>{' '}
                    <span className="form-hint">Follows onboarding, leave and offboarding.</span>
                  </p>
                </div>
              )}
            </div>

            <div className="modal-actions">
              <Button variant="secondary" onClick={closeForm} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>
                {form.mode === 'add' ? 'Add employee' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default Employees
