import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Plus } from 'lucide-react'

import Badge from '../components/common/Badge'
import Button from '../components/common/Button'
import DataTable from '../components/common/DataTable'
import EmployeePicker from '../components/common/EmployeePicker'
import Modal from '../components/common/Modal'
import PageHeader from '../components/common/PageHeader'
import { useAuth } from '../components/auth/authContext'
import { useConfirm, useToast } from '../components/common/feedbackContext'
import { createUser, getUsers, updateUser } from '../services/userService'

const PASSWORD_MIN = 8

// What each role can do (mirrors backend/src/services/permissions.js).
const ROLES = [
  { value: 'admin', label: 'Admin', summary: 'Everything, including payroll, settings, deletes and these logins.' },
  { value: 'manager', label: 'Manager', summary: 'Sees the workspace except payroll; approves leave; runs tasks, attendance and reviews. No deletes or settings.' },
  { value: 'employee', label: 'Employee', summary: 'Only their own space: leave requests, tasks, payslips and announcements for them.' },
]
const roleLabel = (value) => ROLES.find((role) => role.value === value)?.label || value

const formatWhen = (value) =>
  value ? new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Never'

const emptyForm = { name: '', email: '', role: 'employee', employeeId: '', password: '', active: true }

/*
 * Users & access (admins): who can sign in, and as what.
 * A login is separate from an employee record; an employee login is
 * linked to one (that's how "my leave" and "my payslips" are found).
 * Nobody's password is ever shown: an admin sets a new one instead.
 */
function Users() {
  const { user: me } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null) // { mode: 'add' | 'edit', values }
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      setUsers(await getUsers())
      setError('')
    } catch (err) {
      setError(err.message || 'Could not load the logins')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openAdd = () => {
    setFormError('')
    setForm({ mode: 'add', values: emptyForm })
  }
  const openEdit = (user) => {
    setFormError('')
    setForm({ mode: 'edit', id: user.id, values: { ...emptyForm, ...user, password: '' } })
  }
  const set = (field, value) => setForm((current) => ({ ...current, values: { ...current.values, [field]: value } }))

  const values = form?.values || emptyForm
  const passwordProblem =
    values.password && values.password.length < PASSWORD_MIN ? `Use at least ${PASSWORD_MIN} characters.` : ''
  const canSave =
    values.name.trim() &&
    values.email.trim() &&
    (values.role !== 'employee' || values.employeeId) &&
    (form?.mode === 'edit' || values.password.length >= PASSWORD_MIN) &&
    !passwordProblem

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setFormError('')

    const body = {
      name: values.name.trim(),
      email: values.email.trim(),
      role: values.role,
      employeeId: values.employeeId || '',
      ...(values.password && { password: values.password }),
    }

    try {
      if (form.mode === 'add') {
        const created = await createUser(body)
        toast.success(`Login created for ${created.name}. Share the password with them privately.`)
      } else {
        const updated = await updateUser(form.id, { ...body, active: values.active })
        toast.success(`${updated.name}’s login updated${values.password ? ' (new password set)' : ''}`)
      }
      setForm(null)
      load()
    } catch (err) {
      setFormError(err.message || 'Could not save the login')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (user) => {
    if (user.active) {
      const ok = await confirm({
        title: `Switch off ${user.name}’s login?`,
        message: 'They are signed out everywhere at once and can’t sign in until it is switched on again. Their records stay as they are.',
        confirmLabel: 'Switch off',
        tone: 'danger',
      })
      if (!ok) return
    }
    try {
      await updateUser(user.id, { active: !user.active })
      toast.success(`${user.name}’s login switched ${user.active ? 'off' : 'on'}`)
      load()
    } catch (err) {
      toast.error(err.message || 'Could not change the login')
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Person',
      sortable: true,
      render: (user) => (
        <div>
          <div className="table-primary">
            {user.name}
            {user.id === me?.id && <span className="table-secondary"> (you)</span>}
          </div>
          <div className="table-secondary">{user.email}</div>
        </div>
      ),
    },
    { key: 'role', label: 'Role', sortable: true, render: (user) => <Badge>{roleLabel(user.role)}</Badge> },
    { key: 'employeeId', label: 'Employee record', sortable: true, render: (user) => user.employeeId || '—' },
    { key: 'active', label: 'Status', render: (user) => <Badge>{user.active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'lastLoginAt', label: 'Last sign-in', sortable: true, sortValue: (user) => user.lastLoginAt || '', render: (user) => formatWhen(user.lastLoginAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (user) => (
        <div className="table-actions">
          <Button size="small" variant="secondary" onClick={() => openEdit(user)} aria-label={`Edit ${user.name}’s login`}>
            Edit
          </Button>
          {user.id !== me?.id && (
            <Button size="small" variant="ghost" onClick={() => toggleActive(user)}>
              {user.active ? 'Switch off' : 'Switch on'}
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="page">
      <PageHeader
        title="Users & access"
        description="Who can sign in to EMS, and what their role lets them do."
        action={
          <Button icon={<Plus size={16} aria-hidden="true" />} onClick={openAdd}>
            Add login
          </Button>
        }
      />

      <ul className="mb-6 grid gap-3 md:grid-cols-3" aria-label="Roles">
        {ROLES.map((role) => (
          <li key={role.value} className="rounded-[14px] border border-line bg-surface p-4 shadow-[var(--shadow-level-2)]">
            <p className="text-sm font-semibold">{role.label}</p>
            <p className="mt-1 text-xs text-ink-secondary">{role.summary}</p>
          </li>
        ))}
      </ul>

      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      <DataTable caption="Logins" columns={columns} data={users} loading={loading} emptyMessage="No logins yet." />

      {form && (
        <Modal title={form.mode === 'add' ? 'Add a login' : `Edit ${form.values.name}’s login`} onClose={() => !saving && setForm(null)}>
          <form onSubmit={handleSubmit} noValidate>
            {formError && <div className="ui-alert ui-alert-error" role="alert">{formError}</div>}

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="user-name">Name</label>
                <input id="user-name" value={values.name} onChange={(event) => set('name', event.target.value)} required />
              </div>

              <div className="form-group">
                <label htmlFor="user-email">Email (they sign in with it)</label>
                <input id="user-email" type="email" value={values.email} onChange={(event) => set('email', event.target.value)} required />
              </div>

              <div className="form-group">
                <label htmlFor="user-role">Role</label>
                <select id="user-role" value={values.role} onChange={(event) => set('role', event.target.value)} disabled={form.id === me?.id}>
                  {ROLES.map((role) => (
                    <option key={role.value} value={role.value}>{role.label}</option>
                  ))}
                </select>
                <p className="form-hint">{ROLES.find((role) => role.value === values.role)?.summary}</p>
              </div>

              <div className="form-group">
                <label htmlFor="user-employee">
                  Employee record{values.role === 'employee' ? '' : ' (optional)'}
                </label>
                <EmployeePicker
                  id="user-employee"
                  value={values.employeeId}
                  onChange={(employee) => {
                    set('employeeId', employee?.employeeId || '')
                    if (employee && form.mode === 'add') {
                      setForm((current) => ({
                        ...current,
                        values: {
                          ...current.values,
                          employeeId: employee.employeeId,
                          name: current.values.name || employee.name,
                          email: current.values.email || employee.email || '',
                        },
                      }))
                    }
                  }}
                  allowUnassigned={values.role !== 'employee'}
                  unassignedLabel="Not linked"
                  unassignedHint="No leave, tasks or payslips of their own"
                  required={values.role === 'employee'}
                />
                <p className="form-hint">Links their own leave, tasks and payslips to this login.</p>
              </div>

              <div className="form-group form-group-full">
                <label htmlFor="user-password">
                  {form.mode === 'add' ? 'Password' : 'New password (leave empty to keep the current one)'}
                </label>
                <input
                  id="user-password"
                  type="password"
                  autoComplete="new-password"
                  value={values.password}
                  onChange={(event) => set('password', event.target.value)}
                  aria-invalid={passwordProblem ? 'true' : undefined}
                  aria-describedby="user-password-hint"
                  required={form.mode === 'add'}
                />
                <p id="user-password-hint" className="form-hint">
                  {passwordProblem ||
                    `At least ${PASSWORD_MIN} characters. Give it to them privately; they can change it under their name, top right.`}
                </p>
              </div>
            </div>

            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setForm(null)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={!canSave} icon={<KeyRound size={16} aria-hidden="true" />}>
                {form.mode === 'add' ? 'Create login' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default Users
