import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  ChartColumn,
  CircleAlert,
  Inbox,
  IndianRupee,
  ListChecks,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react'

import RecentEmployees from '../components/dashboard/RecentEmployees'
import DepartmentOverview from '../components/dashboard/DepartmentOverview'
import TaskOverview from '../components/dashboard/TaskOverview'
import ActivityFeed from '../components/dashboard/ActivityFeed'
import TodayPanel from '../components/dashboard/TodayPanel'
import { Skeleton } from '../components/common/Skeleton'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { getDashboard } from '../services/dashboardService'
import { todayKey } from '../utils/leave'

const plural = (count, singular, pluralWord = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralWord}`

const capitalize = (text) =>
  text.charAt(0).toUpperCase() + text.slice(1)

function getGreeting(date) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function buildSummary({
  totalEmployees,
  totalDepartments,
  onLeave,
  overdueTasks,
  openTasks,
}) {
  if (totalEmployees === 0) {
    return 'There are no employees yet. Add your first employee to get the workspace started.'
  }

  const intro = `You have ${plural(totalEmployees, 'person', 'people')} across ${plural(totalDepartments, 'department')}.`
  const details = []

  if (onLeave > 0) {
    details.push(`${onLeave} ${onLeave === 1 ? 'is' : 'are'} on leave`)
  }

  if (overdueTasks > 0) {
    details.push(`${plural(overdueTasks, 'task')} ${overdueTasks === 1 ? 'is' : 'are'} overdue`)
  } else if (openTasks > 0) {
    details.push(`${plural(openTasks, 'task')} still open`)
  } else {
    details.push('there are no open tasks')
  }

  const detailSentence =
    details.length === 1 ? details[0] : `${details[0]}, and ${details[1]}`

  return `${intro} ${capitalize(detailSentence)}.`
}

function Dashboard() {
  const {
    data: dashboard,
    loading,
    error,
    reload,
  } = useLiveQuery(getDashboard)

  const greeting = getGreeting(new Date())

  const employees = dashboard?.employees || {}
  const departments = dashboard?.departments || {}
  const tasks = dashboard?.tasks || {}
  const pendingLeave = dashboard?.leave?.pending || 0
  const overdueOnboarding = dashboard?.onboarding?.overdueSteps || 0
  const openOnboarding = dashboard?.onboarding?.open || 0
  const leavingSoon = dashboard?.offboarding?.leavingSoon || 0
  const openOffboarding = dashboard?.offboarding?.open || 0
  const documents = dashboard?.documents || {}

  const totalEmployees = employees.total || 0
  const activeEmployees = employees.active || 0
  const onLeave = employees.onLeave || 0
  const totalDepartments = departments.total || 0
  const totalTasks = tasks.total || 0
  const pendingTasks = tasks.pending || 0
  const overdueTasks = tasks.overdue || 0
  const openTasks = totalTasks - (tasks.completed || 0)

  const activePercentage =
    totalEmployees > 0 ? Math.round((activeEmployees / totalEmployees) * 100) : 0

  const attentionItems = [
    pendingLeave > 0 && {
      label: `${plural(pendingLeave, 'leave request')} to review`,
      path: '/approvals',
    },
    overdueOnboarding > 0 && {
      label: `${plural(overdueOnboarding, 'overdue onboarding step')}`,
      path: '/approvals',
    },
    openOnboarding > 0 && {
      label: `${openOnboarding} ${openOnboarding === 1 ? 'person' : 'people'} onboarding`,
      path: '/onboarding',
    },
    documents.expired > 0 && {
      label: `${plural(documents.expired, 'expired document')}`,
      path: '/approvals',
    },
    documents.expiring > 0 && {
      label: `${plural(documents.expiring, 'document')} expiring in 30 days`,
      path: '/approvals',
    },
    documents.unverified > 0 && {
      label: `${plural(documents.unverified, 'document')} to verify`,
      path: '/approvals',
    },
    openOffboarding > 0 && {
      label:
        leavingSoon > 0
          ? `${leavingSoon} ${leavingSoon === 1 ? 'person' : 'people'} leaving in 14 days`
          : `${openOffboarding} ${openOffboarding === 1 ? 'person' : 'people'} offboarding`,
      path: '/offboarding',
    },
    overdueTasks > 0 && {
      label: `${plural(overdueTasks, 'overdue task')}`,
      path: '/tasks',
    },
    pendingTasks > 0 && {
      label: `${plural(pendingTasks, 'pending task')}`,
      path: '/tasks',
    },
    onLeave > 0 && {
      label: `${plural(onLeave, 'employee')} on leave`,
      path: '/leave',
    },
  ].filter(Boolean)

  const hasData = !loading && !error && dashboard

  const kpiCards = [
    {
      title: 'Total People',
      value: totalEmployees,
      sub: onLeave > 0 ? `${onLeave} currently on leave` : 'Current headcount',
      icon: Users,
      tone: 'bg-brand-soft text-brand',
      to: '/employees',
    },
    {
      title: 'Active Staff',
      value: activeEmployees,
      sub: `${activePercentage}% of organisation`,
      icon: UserCheck,
      tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      to: '/employees',
    },
    {
      title: 'Departments',
      value: totalDepartments,
      sub: 'Live team structure',
      icon: Building2,
      tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
      to: '/departments',
    },
    {
      title: 'Tasks',
      value: totalTasks,
      sub: overdueTasks > 0 ? `${overdueTasks} overdue` : `${openTasks} still open`,
      icon: ListChecks,
      tone:
        overdueTasks > 0
          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
          : 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
      to: '/tasks',
      warn: overdueTasks > 0,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Row 1: Executive Header & Quick Actions */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-surface p-6 shadow-xs lg:flex-row lg:items-center">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-brand">
            {/* Same calendar day as "Today at a glance": the server's day
                key when loaded, else this browser's local day. Formatted
                as a day key (UTC midnight) so no time zone shifts it. */}
            {new Date(`${dashboard?.today?.date || todayKey()}T00:00:00Z`).toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            })}
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {greeting}
          </h1>

          {loading ? (
            <Skeleton className="mt-2 h-5 w-80" />
          ) : hasData ? (
            <p className="mt-1.5 text-sm text-ink-secondary">
              {buildSummary({
                totalEmployees,
                totalDepartments,
                onLeave,
                overdueTasks,
                openTasks,
              })}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/employees?action=add"
            className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:bg-brand-hover active:scale-[0.98]"
          >
            <UserPlus size={14} />
            Add Employee
          </Link>
          <Link
            to="/approvals"
            className="inline-flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-line-input hover:bg-surface-muted"
          >
            <Inbox size={14} className="text-brand" />
            Approvals
          </Link>
          <Link
            to="/payroll"
            className="inline-flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-line-input hover:bg-surface-muted"
          >
            <IndianRupee size={14} className="text-brand" />
            Payroll
          </Link>
          <Link
            to="/analytics"
            className="inline-flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-line-input hover:bg-surface-muted"
          >
            <ChartColumn size={14} className="text-brand" />
            Analytics
          </Link>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm"
          role="alert"
        >
          <CircleAlert size={20} className="mt-0.5 shrink-0 text-rose-500" />
          <div className="flex-1">
            <h2 className="font-semibold text-ink">We couldn't load the overview</h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Couldn’t load dashboard data right now. Please try again.
            </p>
            <button
              type="button"
              onClick={reload}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <RefreshCw size={13} />
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Row 2: Actionable Alerts Strip */}
      {hasData && attentionItems.length > 0 && (
        <section
          aria-labelledby="dash-attention-title"
          className="rounded-2xl border border-amber-500/25 bg-amber-500/8 p-4 sm:p-5"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <CircleAlert size={15} />
            <h2 id="dash-attention-title">Needs your attention</h2>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {attentionItems.map((item) => (
              <li key={item.label}>
                <Link
                  to={item.path}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink shadow-2xs transition-colors hover:border-brand/40 hover:text-brand"
                >
                  {item.label}
                  <ArrowRight size={12} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Row 3: Macro KPI Cards */}
      {loading && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {[1, 2, 3, 4].map((key) => (
            <div key={key} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </section>
      )}

      {hasData && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Key metrics">
          {kpiCards.map((card) => {
            const Icon = card.icon
            return (
              <Link
                key={card.title}
                to={card.to}
                className="group flex flex-col justify-between rounded-xl border border-line bg-surface p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold tracking-wider text-ink-secondary uppercase">
                    {card.title}
                  </span>
                  <span
                    className={`inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg ${card.tone}`}
                  >
                    <Icon size={17} />
                  </span>
                </div>
                <div className="mt-3">
                  <p className="font-display text-3xl font-bold tracking-tight text-ink tabular-nums">
                    {card.value}
                  </p>
                  <p
                    className={`mt-1 text-xs ${
                      card.warn
                        ? 'font-semibold text-amber-600 dark:text-amber-400'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {card.sub}
                  </p>
                </div>
              </Link>
            )
          })}
        </section>
      )}

      {/* Row 4: Today Pulse */}
      {hasData && (
        <TodayPanel
          today={dashboard.today}
          approvalsWaiting={dashboard.approvals?.waiting || 0}
        />
      )}

      {/* Row 5: Operational Bento Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <RecentEmployees
            employees={dashboard?.recentEmployees}
            loading={loading && !dashboard}
            error={dashboard ? '' : error}
          />
          <ActivityFeed />
        </div>

        <div className="space-y-6 lg:col-span-6">
          <TaskOverview
            summary={dashboard?.tasks}
            loading={loading && !dashboard}
            error={dashboard ? '' : error}
          />
          <DepartmentOverview
            departments={dashboard?.departments?.list}
            loading={loading && !dashboard}
            error={dashboard ? '' : error}
          />
        </div>
      </div>
    </div>
  )
}

export default Dashboard
