import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarCheck, CalendarDays, FileText, Laptop, ListChecks, Megaphone, Pencil, Phone, Plane, Printer, Star, UserRound, Wallet } from 'lucide-react'

import Badge from '../components/common/Badge'
import Button from '../components/common/Button'
import EmptyState from '../components/common/EmptyState'
import LeaveBalances from '../components/leave/LeaveBalances'
import LeaveRequestModal from '../components/leave/LeaveRequestModal'
import Payslip from '../components/payroll/Payslip'
import { useAuth } from '../components/auth/authContext'
import { useConfirm, useToast } from '../components/common/feedbackContext'
import { useLiveEvents } from '../components/live/liveEventsContext'
import { getEmployeeOverview } from '../services/employeeService'
import { cancelLeave } from '../services/leaveService'
import { updateTask } from '../services/taskService'
import { getAnnouncements } from '../services/announcementService'
import { getAvatarColor, getInitials } from '../utils/avatar'
import { formatMoney } from '../utils/money'
import { formatDay, formatRange, plural } from '../utils/leave'
import { expiryInfo, safeFileUrl } from '../utils/documents'
import ContactDetailsModal from '../components/employees/ContactDetailsModal'
import { TASK_STATUSES, formatDue } from '../utils/tasks'
import SalarySection from '../components/salary/SalarySection'

/*
 * "My space": what a signed-in person needs about themselves.
 * Employees start here; admins and managers reach it from their
 * account menu when their login is linked to an employee record.
 *
 * Everything comes from the person's own overview
 * (GET /api/employees/:id/overview, which the server only lets them
 * open for themselves) plus announcements meant for them.
 */
function MySpace() {
  const { employee: me, user } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [searchParams, setSearchParams] = useSearchParams()

  const [overview, setOverview] = useState(null)
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requesting, setRequesting] = useState(searchParams.get('request') === 'leave')
  const [printing, setPrinting] = useState(null)
  const [editingContact, setEditingContact] = useState(false)
  const [eventCount, setEventCount] = useState(0) // refreshes the salary section too

  const employeeId = me?.employeeId

  const load = useCallback(async () => {
    if (!employeeId) return
    try {
      const [data, news] = await Promise.all([
        getEmployeeOverview(employeeId),
        getAnnouncements().catch(() => ({ items: [] })),
      ])
      setOverview(data)
      setAnnouncements(news.items.slice(0, 3))
      setError('')
    } catch (err) {
      setError(err.message || 'Could not load your details')
    } finally {
      setLoading(false)
    }
  }, [employeeId])

  useEffect(() => {
    load()
  }, [load])

  // Your leave was decided, a task assigned, a payslip processed…
  // (the server only sends this person their own events).
  useLiveEvents((event) => {
    if (event.employeeId === employeeId || event.module === 'announcements') {
      load()
      setEventCount((count) => count + 1)
    }
  })

  // Print once the payslip is in the page, then remove it again.
  useEffect(() => {
    if (!printing) return undefined
    const done = () => setPrinting(null)
    window.addEventListener('afterprint', done, { once: true })
    const frame = requestAnimationFrame(() => window.print())
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('afterprint', done)
    }
  }, [printing])

  const closeRequest = () => {
    setRequesting(false)
    if (searchParams.has('request')) setSearchParams({}, { replace: true })
  }

  const withdraw = async (leave) => {
    const ok = await confirm({
      title: 'Withdraw this request?',
      message: `${leave.type} leave, ${formatRange(leave.from, leave.to)} (${plural(leave.days, 'day')}).`,
      confirmLabel: 'Withdraw',
      cancelLabel: 'Keep it',
      tone: 'danger',
    })
    if (!ok) return
    try {
      await cancelLeave(leave._id)
      toast.success('Request withdrawn')
      load()
    } catch (err) {
      toast.error(err.message || 'Could not withdraw the request')
    }
  }

  const moveTask = async (task, status) => {
    try {
      await updateTask(task._id, { status })
      toast.success(`“${task.title}” moved to ${status}`)
      load()
    } catch (err) {
      toast.error(err.message || 'Could not update the task')
    }
  }

  if (!employeeId) {
    return (
      <EmptyState
        icon={<UserRound size={20} strokeWidth={1.75} />}
        title="Your login isn’t linked to an employee record"
        description={`${user?.name || 'This account'} can use the workspace, but has no leave, tasks or payslips of its own. An admin can link it under Users & access.`}
      />
    )
  }

  if (loading) {
    return <p className="ui-loading" role="status">Loading your space…</p>
  }

  if (error || !overview) {
    return <EmptyState title="Couldn’t load your space" description={error} action={<Button onClick={load}>Try again</Button>} />
  }

  const { employee, leave, payroll, tasks, assets, reviews, attendance, documents } = overview
  const attendanceCounts = Object.entries(attendance?.summary || {}).sort(([, a], [, b]) => b - a)
  const emergency = employee.emergencyContact
  const openTasks = tasks.filter((task) => task.status !== 'Completed')
  const pending = leave.records.filter((item) => item.status === 'Pending')
  const annual = leave.balances?.find((balance) => balance.type === 'Annual')
  const latestPay = payroll[0]

  const stats = [
    { label: 'Annual leave left', value: annual && annual.remaining !== null ? plural(annual.remaining, 'day') : '—', hint: annual ? `${annual.used} used this year` : 'No allowance set' },
    { label: 'Pending requests', value: pending.length, hint: pending.length ? 'Waiting for a decision' : 'Nothing waiting' },
    { label: 'Open tasks', value: openTasks.length, hint: `${tasks.length} in total` },
    { label: 'Latest payslip', value: latestPay ? formatMoney(latestPay.net) : '—', hint: latestPay ? latestPay.month : 'None yet' },
  ]

  return (
    <div className="p360-page">
      <header className="p360-header">
        <span className="p360-avatar" style={{ background: getAvatarColor(employee.name) }} aria-hidden="true">
          {getInitials(employee.name)}
        </span>
        <div className="p360-header-text">
          <div className="p360-title-row">
            <h1>Hi, {employee.name.split(' ')[0]}</h1>
            <Badge>{employee.status}</Badge>
          </div>
          <p className="p360-subtitle">
            {employee.role} · {employee.department} · {employee.employeeId}
          </p>
          <div className="p360-header-actions">
            <Button size="small" icon={<Plane size={14} aria-hidden="true" />} onClick={() => setRequesting(true)}>
              Request leave
            </Button>
          </div>
        </div>
      </header>

      <section className="p360-stats" aria-label="At a glance">
        {stats.map((stat) => (
          <div className="p360-stat" key={stat.label}>
            <span className="p360-stat-label">{stat.label}</span>
            <strong>{stat.value}</strong>
            <span className="p360-stat-hint">{stat.hint}</span>
          </div>
        ))}
      </section>

      <div className="p360-grid">
        <Section title="My leave" icon={CalendarDays} count={leave.records.length}>
          {leave.balances && (
            <div className="p360-balances">
              <LeaveBalances balances={leave.balances} />
            </div>
          )}
          <List
            items={leave.records.slice(0, 8)}
            empty="No leave requests yet."
            render={(item) => (
              <li className="p360-row" key={item._id}>
                <div className="p360-row-text">
                  <strong>{item.type} leave</strong>
                  <span>
                    {formatRange(item.from, item.to)} · {plural(item.days, 'day')}
                    {item.status === 'Rejected' && item.decisionNote ? ` · “${item.decisionNote}”` : ''}
                    {item.status === 'Pending' && item.managerApproval?.at ? ` · approved by ${item.managerApproval.by}, waiting for an admin` : ''}
                  </span>
                </div>
                {item.status === 'Pending' && (
                  <Button size="small" variant="ghost" onClick={() => withdraw(item)}>
                    Withdraw
                  </Button>
                )}
                <Badge>{item.status}</Badge>
              </li>
            )}
          />
        </Section>

        <Section
          title="My details"
          icon={Phone}
          action={
            <Button size="small" variant="secondary" icon={<Pencil size={14} aria-hidden="true" />} onClick={() => setEditingContact(true)}>
              Edit
            </Button>
          }
        >
          <dl className="me-details">
            <div><dt>Work email</dt><dd>{employee.email || '—'}</dd></div>
            <div><dt>Phone</dt><dd>{employee.phone || <span className="me-missing">Not added</span>}</dd></div>
            <div><dt>Address</dt><dd>{employee.address || <span className="me-missing">Not added</span>}</dd></div>
            <div>
              <dt>Emergency contact</dt>
              <dd>
                {emergency?.name
                  ? `${emergency.name}${emergency.relationship ? ` (${emergency.relationship})` : ''} · ${emergency.phone}`
                  : <span className="me-missing">Not added</span>}
              </dd>
            </div>
            <div><dt>Manager</dt><dd>{employee.manager || '—'}</dd></div>
            <div><dt>Joined</dt><dd>{employee.joiningDate ? formatDay(employee.joiningDate) : '—'}</dd></div>
          </dl>
        </Section>

        <Section title="My attendance" icon={CalendarCheck} count={attendance?.recent.length ?? 0}>
          {attendanceCounts.length > 0 && (
            <p className="me-attendance-summary">
              Last {plural(attendance.recent.length, 'record')}:{' '}
              {attendanceCounts.map(([status, count]) => `${count} ${status}`).join(' · ')}
            </p>
          )}
          <List
            items={(attendance?.recent || []).slice(0, 7)}
            empty="No attendance marked yet."
            render={(day) => (
              <li className="p360-row" key={day._id}>
                <div className="p360-row-text">
                  <strong>{formatDay(day.date)}</strong>
                  <span>
                    {day.checkIn ? `${day.checkIn}${day.checkOut ? ` – ${day.checkOut}` : ''}` : 'No check-in time'}
                    {day.hours ? ` · ${day.hours} h` : ''}
                  </span>
                </div>
                <Badge>{day.status}</Badge>
              </li>
            )}
          />
        </Section>

        <Section title="My documents" icon={FileText} count={documents?.length ?? 0}>
          <List
            items={documents || []}
            empty="No documents on file. HR adds them here."
            render={(doc) => {
              const expiry = expiryInfo(doc.expiryDate)
              const href = safeFileUrl(doc.fileUrl)
              return (
                <li className="p360-row" key={doc._id}>
                  <div className="p360-row-text">
                    <strong>
                      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{doc.documentName}</a> : doc.documentName}
                    </strong>
                    <span>
                      {doc.documentType}
                      {expiry.text ? ` · ${expiry.text}` : doc.expiryDate ? ` · valid until ${formatDay(doc.expiryDate)}` : ''}
                    </span>
                  </div>
                  <Badge>{expiry.state === 'expired' ? 'Expired' : doc.status}</Badge>
                </li>
              )
            }}
          />
        </Section>

        <Section title="My tasks" icon={ListChecks} count={tasks.length}>
          <List
            items={tasks}
            empty="No tasks assigned to you."
            render={(task) => (
              <li className="p360-row" key={task._id}>
                <div className="p360-row-text">
                  <strong>{task.title}</strong>
                  <span>{task.priority} priority · due {formatDue(task.dueDate)}</span>
                </div>
                <label className="visually-hidden" htmlFor={`task-status-${task._id}`}>
                  Status of {task.title}
                </label>
                <select
                  id={`task-status-${task._id}`}
                  value={task.status}
                  onChange={(event) => moveTask(task, event.target.value)}
                >
                  {TASK_STATUSES.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </li>
            )}
          />
        </Section>

        <SalarySection employeeId={employeeId} title="My salary" refreshKey={eventCount} />

        <Section title="My payslips" icon={Wallet} count={payroll.length}>
          <List
            items={payroll}
            empty="No payslips yet. They appear here once payroll is processed."
            render={(item) => (
              <li className="p360-row" key={item._id}>
                <div className="p360-row-text">
                  <strong>{item.month}</strong>
                  <span>{item.type === 'Final settlement' ? 'Final settlement' : 'Monthly salary'}</span>
                </div>
                <span className="p360-row-aside">{formatMoney(item.net)}</span>
                <Button size="small" variant="secondary" icon={<Printer size={14} aria-hidden="true" />} onClick={() => setPrinting(item)} aria-label={`Print payslip for ${item.month}`}>
                  Print
                </Button>
              </li>
            )}
          />
        </Section>

        <Section title="Announcements" icon={Megaphone} to="/announcements" linkLabel="All announcements">
          <List
            items={announcements}
            empty="No announcements right now."
            render={(item) => (
              <li className="p360-row" key={item._id}>
                <div className="p360-row-text">
                  <strong>{item.title}</strong>
                  <span>{item.category} · {item.audience}</span>
                </div>
                {item.pinned && <Badge>Pinned</Badge>}
              </li>
            )}
          />
        </Section>

        <Section title="Equipment" icon={Laptop} count={assets.length}>
          <List
            items={assets}
            empty="No company equipment assigned to you."
            render={(asset) => (
              <li className="p360-row" key={asset._id}>
                <div className="p360-row-text">
                  <strong>{asset.assetName}</strong>
                  <span>{asset.assetId} · {asset.category}</span>
                </div>
                <Badge>{asset.condition}</Badge>
              </li>
            )}
          />
        </Section>

        <Section title="My reviews" icon={Star} count={reviews.length}>
          <List
            items={reviews}
            empty="No performance reviews yet."
            render={(review) => (
              <li className="p360-row" key={review._id}>
                <div className="p360-row-text">
                  <strong>{review.reviewPeriod}</strong>
                  <span>Reviewed by {review.reviewer}</span>
                </div>
                <span className="p360-row-aside">{review.rating} / 5</span>
              </li>
            )}
          />
        </Section>
      </div>

      {editingContact && (
        <ContactDetailsModal employee={employee} onClose={() => setEditingContact(false)} onSaved={load} />
      )}

      <LeaveRequestModal
        isOpen={requesting}
        onClose={closeRequest}
        onCreated={load}
        employee={{ employeeId: employee.employeeId, name: employee.name }}
      />

      {printing &&
        createPortal(
          <div className="payslip-print">
            <Payslip record={printing} employee={employee} />
          </div>,
          document.body,
        )}
    </div>
  )
}

function Section({ title, icon: Icon, to, linkLabel, count, action, children }) {
  const id = `me-${title.replace(/\s+/g, '-').toLowerCase()}`
  return (
    <section className="p360-section" aria-labelledby={id}>
      <header className="p360-section-header">
        <h2 id={id}>
          <Icon size={16} aria-hidden="true" />
          {title}
          {count !== undefined && <span className="p360-count">{count}</span>}
        </h2>
        {to && (
          <Link to={to} className="p360-section-link">
            {linkLabel}
          </Link>
        )}
        {action}
      </header>
      {children}
    </section>
  )
}

function List({ items, empty, render }) {
  if (items.length === 0) return <p className="p360-empty">{empty}</p>
  return <ul className="p360-list">{items.map(render)}</ul>
}

export default MySpace
