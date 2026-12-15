import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  LifeBuoy,
  Menu,
  Moon,
  RefreshCw,
  ServerOff,
  Settings,
  Sun,
  X,
} from 'lucide-react'

import { navigationPillars } from '../config/navigation'
import { getDashboard } from '../services/dashboardService'
import { applyTheme, getInitialTheme } from '../utils/theme'
import { useFocusTrap } from '../hooks/useFocusTrap'

const CONNECTED_RULES = [
  {
    title: 'Hiring → Onboarding',
    detail:
      'Marking a candidate as Hired creates the employee record, links the candidate, and spawns an onboarding checklist with due dates.',
    to: '/recruitment',
    action: 'Open Recruitment',
  },
  {
    title: 'Leave → Attendance & Status',
    detail:
      'Leave counts working days only (skipping weekends and holidays). Approving leave populates attendance and updates employee status.',
    to: '/leave',
    action: 'Open Leave',
  },
  {
    title: 'Attendance → Monthly Payroll',
    detail:
      'One-click payroll generation pulls unpaid leave and unexplained absences as transparent deductions and pro-rates leavers.',
    to: '/payroll',
    action: 'Open Payroll',
  },
  {
    title: 'Offboarding → Assets & Archive',
    detail:
      'Exit checklists are built from the assets each person holds. Completing offboarding frees their equipment and marks them Inactive.',
    to: '/offboarding',
    action: 'Open Offboarding',
  },
]

function Landing() {
  const [theme, setTheme] = useState(() => getInitialTheme())
  const [status, setStatus] = useState({ state: 'loading', data: null })
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useFocusTrap(menuOpen, { onEscape: () => setMenuOpen(false) })

  const loadLiveSummary = () => {
    setStatus({ state: 'loading', data: null })
    getDashboard()
      .then((data) => setStatus({ state: 'online', data }))
      .catch(() => setStatus({ state: 'offline', data: null }))
  }

  useEffect(() => {
    let ignore = false
    getDashboard()
      .then((data) => {
        if (!ignore) setStatus({ state: 'online', data })
      })
      .catch(() => {
        if (!ignore) setStatus({ state: 'offline', data: null })
      })
    return () => {
      ignore = true
    }
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyTheme(next)
  }

  const summary = status.data
  const totalEmployees = summary?.employees?.total ?? 0
  const activeEmployees = summary?.employees?.active ?? 0
  const totalDepartments = summary?.departments?.total ?? 0
  const approvalsWaiting = summary?.approvals?.waiting ?? 0

  return (
    <div className="min-h-screen bg-canvas text-ink transition-colors duration-200">
      {/* Architectural Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="group flex items-center gap-3 no-underline">
            <span className="brand-mark h-8 w-8 text-xs transition-transform duration-200 group-hover:scale-105" aria-hidden="true">
              E
            </span>
            <span className="flex flex-col leading-tight">
              <strong className="font-display text-[15px] font-bold tracking-tight text-ink">EMS</strong>
              <span className="text-[11px] font-medium text-ink-secondary">
                HR Workspace
              </span>
            </span>
          </Link>

          <nav aria-label="Workspaces" className="hidden items-center gap-6 text-xs font-medium text-ink-secondary lg:flex">
            {navigationPillars.map((pillar) => (
              <Link
                key={pillar.id}
                to={pillar.defaultPath}
                className="transition-colors hover:text-ink"
              >
                {pillar.title}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="tap-target inline-flex h-8.5 w-8.5 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:border-line-input hover:bg-surface-muted hover:text-ink"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <Link
              to="/help"
              className="hidden h-8.5 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-line-input hover:bg-surface-muted hover:text-ink sm:inline-flex"
            >
              <LifeBuoy size={14} />
              Help
            </Link>

            {/* Below lg the workspace links live in this menu. */}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="tap-target inline-flex h-8.5 w-8.5 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="landing-mobile-menu"
            >
              {menuOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="landing-mobile-menu"
            ref={menuRef}
            aria-label="Workspaces"
            className="border-t border-line bg-surface px-4 py-3 sm:px-6 lg:hidden"
          >
            <ul className="grid gap-1 sm:grid-cols-2">
              {navigationPillars.map((pillar) => {
                const Icon = pillar.icon
                return (
                  <li key={pillar.id}>
                    <Link
                      to={pillar.defaultPath}
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-ink hover:bg-surface-muted"
                    >
                      <Icon size={16} aria-hidden="true" className="text-brand" />
                      {pillar.title}
                    </Link>
                  </li>
                )
              })}
              <li>
                <Link
                  to="/help"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  <LifeBuoy size={16} aria-hidden="true" className="text-brand" />
                  Help
                </Link>
              </li>
            </ul>
          </nav>
        )}
      </header>

      {/* Hero + Live Telemetry Spec */}
      <section className="relative overflow-hidden border-b border-line bg-surface">
        {/* Subtle architectural drafting grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.22]"
          style={{
            backgroundImage:
              'linear-gradient(to right, var(--color-border) 1px, transparent 1px), linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'radial-gradient(ellipse 80% 70% at 50% 30%, #000 40%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 30%, #000 40%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto grid max-w-7xl items-start gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-subtle px-3 py-1 font-mono text-[11px] font-medium tracking-wider text-ink-secondary uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              Connected People Operations
            </div>

            <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-ink sm:text-5xl lg:text-[50px] lg:leading-[1.08]">
              One structured portal for your entire people lifecycle.
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-secondary">
              EMS unifies hiring, onboarding, leave, attendance, payroll, assets, and analytics into{' '}
              <strong className="font-semibold text-ink">6 focused workspaces</strong>. Every action
              updates downstream records automatically and syncs live across open tabs.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all duration-150 hover:bg-brand-hover active:scale-[0.98]"
              >
                Enter Overview
                <ArrowRight size={15} />
              </Link>
              <Link
                to="/approvals"
                className="inline-flex items-center gap-2 rounded-md border border-line-input bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-2xs transition-all duration-150 hover:border-brand/50 hover:bg-brand-soft hover:text-brand active:scale-[0.98]"
              >
                Review Approvals
              </Link>
              <Link
                to="/employees"
                className="inline-flex items-center gap-2 rounded-md border border-line-input bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-2xs transition-all duration-150 hover:border-brand/50 hover:bg-brand-soft hover:text-brand active:scale-[0.98]"
              >
                People Directory
              </Link>
            </div>
          </div>

          {/* Live System Telemetry Card */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-line bg-canvas/90 p-5 shadow-sm backdrop-blur-xs">
              <div className="flex items-center justify-between border-b border-line pb-3.5">
                <div className="flex items-center gap-2">
                  <Activity size={15} className="text-brand" />
                  <span className="font-mono text-[11px] font-semibold tracking-wider text-ink uppercase">
                    Your workspace today
                  </span>
                </div>

                {status.state === 'online' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Connected
                  </span>
                ) : status.state === 'loading' ? (
                  <span className="font-mono text-[11px] font-medium text-ink-secondary" role="status">Connecting…</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">
                    <ServerOff size={11} />
                    Offline
                  </span>
                )}
              </div>

              {status.state === 'online' && (
                <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
                  <div className="bg-surface p-4">
                    <p className="font-mono text-[11px] tracking-wider text-ink-secondary uppercase">
                      Total People
                    </p>
                    <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink tabular-nums">
                      {totalEmployees}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                      {activeEmployees} active
                    </p>
                  </div>
                  <div className="bg-surface p-4">
                    <p className="font-mono text-[11px] tracking-wider text-ink-secondary uppercase">
                      Departments
                    </p>
                    <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink tabular-nums">
                      {totalDepartments}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">Live headcount</p>
                  </div>
                  <div className="bg-surface p-4">
                    <p className="font-mono text-[11px] tracking-wider text-ink-secondary uppercase">
                      Approvals
                    </p>
                    <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink tabular-nums">
                      {approvalsWaiting}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                      <Link to="/approvals" className="text-brand hover:underline">
                        Open inbox →
                      </Link>
                    </p>
                  </div>
                  <div className="bg-surface p-4">
                    <p className="font-mono text-[11px] tracking-wider text-ink-secondary uppercase">
                      Open Tasks
                    </p>
                    <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink tabular-nums">
                      {(summary?.tasks?.total ?? 0) - (summary?.tasks?.completed ?? 0)}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                      {summary?.tasks?.overdue ?? 0} overdue
                    </p>
                  </div>
                </div>
              )}

              {status.state === 'loading' && (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {[1, 2, 3, 4].map((k) => (
                    <div key={k} className="h-22 animate-pulse rounded-lg bg-surface-muted" />
                  ))}
                </div>
              )}

              {status.state === 'offline' && (
                <div className="mt-4 rounded-lg border border-line bg-surface p-4 text-xs leading-relaxed text-ink-secondary">
                  <p className="font-semibold text-ink" role="status">
                    Live workspace metrics are currently unavailable.
                  </p>
                  <p className="mt-1">You can still open any workspace below. Try again in a moment.</p>
                  <button
                    type="button"
                    onClick={loadLiveSummary}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-subtle px-3 py-1.5 font-semibold text-ink hover:bg-surface-muted"
                  >
                    <RefreshCw size={12} />
                    Retry connection
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 6-Pillar Workspace Directory */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-18">
        <div className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-xs font-semibold tracking-widest text-brand uppercase">
              Core Modules
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Jump directly to any module
            </h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              One place for hiring, leave, payroll, and offboarding.
            </p>
          </div>
          <span className="font-mono text-xs text-ink-secondary">
            Tip: press <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-semibold text-ink">Ctrl+K</kbd> to search
          </span>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {navigationPillars.map((pillar) => {
            const PillarIcon = pillar.icon
            return (
              <div
                key={pillar.id}
                className="group flex flex-col justify-between rounded-xl border border-line bg-surface p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-subtle text-brand transition-colors group-hover:border-brand/30 group-hover:bg-brand-soft">
                      <PillarIcon size={18} aria-hidden="true" />
                    </span>
                    <Link
                      to={pillar.defaultPath}
                      className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-brand hover:underline"
                    >
                      Open<span className="visually-hidden"> {pillar.title}</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>

                  <h3 className="mt-4 font-display text-lg font-bold tracking-tight text-ink">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    {pillar.description}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-line pt-4">
                  {pillar.items.map((item) => {
                    const ItemIcon = item.icon
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand"
                      >
                        <ItemIcon size={12} aria-hidden="true" />
                        {item.label}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Connected Rules Reference */}
      <section className="border-t border-line bg-surface py-14 lg:py-18">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold tracking-widest text-brand uppercase">
              Built-in Safeguards
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Automated links across HR workflows
            </h2>
          </div>

          <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
            {CONNECTED_RULES.map((rule) => (
              <div
                key={rule.title}
                className="flex flex-col justify-between bg-surface p-6 transition-colors hover:bg-surface-subtle"
              >
                <div>
                  <h3 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                    <CheckCircle2 size={16} className="shrink-0 text-brand" aria-hidden="true" />
                    {rule.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{rule.detail}</p>
                </div>
                <div className="mt-4">
                  <Link
                    to={rule.to}
                    className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-brand hover:underline"
                  >
                    {rule.action}
                    <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-canvas py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 text-xs text-ink-secondary sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="brand-mark h-7 w-7 text-xs" aria-hidden="true">
              E
            </span>
            <span className="font-mono text-[11px]">
              <strong className="font-sans text-xs text-ink">EMS</strong> · Connected HR operations, hire to retire.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-medium">
            <Link to="/reports" className="hover:text-ink">
              Reports
            </Link>
            <Link to="/activity" className="hover:text-ink">
              Activity Log
            </Link>
            <Link to="/settings" className="inline-flex items-center gap-1 hover:text-ink">
              <Settings size={13} />
              Settings
            </Link>
            <Link to="/help" className="inline-flex items-center gap-1 hover:text-ink">
              <LifeBuoy size={13} />
              Help &amp; System Status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default Landing
