import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  IndianRupee,
  LifeBuoy,
  Megaphone,
  Menu,
  Moon,
  Plane,
  Plus,
  Search,
  Settings,
  Sun,
  UserPlus,
  X,
} from 'lucide-react'

import { getNavigationMatch, mySpaceRoute, visibleNavigation } from '../../config/navigation'
import NotificationBell from '../live/NotificationBell'
import UserMenu from '../auth/UserMenu'
import { useAuth } from '../auth/authContext'
import { useFocusTrap } from '../../hooks/useFocusTrap'

/*
 * Modern two-tier horizontal navigation (inspired by BambooHR / Gusto):
 *   Tier 1: Dark slate primary bar with Brand, 6 Workspace Pillars, and Utility actions.
 *   Tier 2: Clean light/surface contextual sub-tabs for the active pillar.
 *   Mobile: Collapsible drawer for pillars and sub-tabs.
 */
function TopNav({ onOpenCommandPalette, theme, onToggleTheme }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { can, employee } = useAuth()
  // Only what this person's role may open (permissions from the server).
  const nav = visibleNavigation(can, { hasEmployee: Boolean(employee) })
  const match = getNavigationMatch(pathname)
  const activePillar = nav.pillars.find((pillar) => pillar.id === match?.pillar?.id) || null
  const tierTwoItems = activePillar ? activePillar.items : [...(employee ? [mySpaceRoute] : []), ...nav.utilities]

  // "Create" menu: the shortcuts this person may use.
  const createItems = [
    { label: 'Add Employee', icon: UserPlus, to: '/employees?action=add', show: can('employees.write') },
    { label: 'Leave Request', icon: Plane, to: can('leave.write') ? '/leave' : '/me?request=leave', show: can('leave.write') || Boolean(employee) },
    { label: 'Run Payroll', icon: IndianRupee, to: '/payroll', show: can('payroll.write') },
    { label: 'Post Announcement', icon: Megaphone, to: '/announcements', show: can('announcements.write') },
  ].filter((item) => item.show)

  const [mobileOpen, setMobileOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const quickRef = useRef(null)
  const quickButtonRef = useRef(null)

  // Mobile drawer: Tab stays inside, Escape closes it, and focus
  // goes back to the menu button.
  const drawerRef = useFocusTrap(mobileOpen, { onEscape: () => setMobileOpen(false) })

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  // Create menu: closes on a click outside or Escape (focus returns
  // to the Create button); arrow keys move between the items.
  useEffect(() => {
    if (!quickOpen) return undefined
    const handleClick = (e) => {
      if (quickRef.current && !quickRef.current.contains(e.target)) {
        setQuickOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setQuickOpen(false)
        quickButtonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    quickRef.current?.querySelector('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [quickOpen])

  const handleMenuKeys = (event) => {
    const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]')]
    const index = items.indexOf(document.activeElement)
    let next = null
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length]
    else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length]
    else if (event.key === 'Home') next = items[0]
    else if (event.key === 'End') next = items.at(-1)
    else if (event.key === 'Tab') setQuickOpen(false)
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  return (
    <header className="app-topnav sticky top-0 z-40">
      {/* Tier 1: Primary Navigation Bar (aligned with Landing & workspace surface) */}
      <div className="border-b border-line bg-surface/95 text-ink backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Mobile menu + Brand + 6 Primary Pillar Tabs */}
          <div className="flex min-w-0 items-center gap-5">
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="tap-target inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileOpen}
              aria-controls="app-mobile-nav"
            >
              {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>

            <Link
              to="/"
              className="group flex shrink-0 items-center gap-2.5 text-ink no-underline"
              title="Portal Home"
            >
              <span className="brand-mark h-8 w-8 text-xs transition-transform duration-200 group-hover:scale-105" aria-hidden="true">
                E
              </span>
              <span className="flex flex-col leading-tight whitespace-nowrap">
                <strong className="font-display text-sm font-bold tracking-tight text-ink">
                  EMS
                </strong>
                <span className="text-[11px] font-medium text-ink-secondary">
                  HR Workspace
                </span>
              </span>
            </Link>

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary workspaces">
              {employee && (
                <Link
                  to={mySpaceRoute.path}
                  aria-current={pathname === mySpaceRoute.path ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs whitespace-nowrap transition-all duration-150 ${
                    pathname === mySpaceRoute.path
                      ? 'bg-brand-soft font-semibold text-brand'
                      : 'font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <mySpaceRoute.icon size={14} aria-hidden="true" className={pathname === mySpaceRoute.path ? 'text-brand' : 'opacity-75'} />
                  <span>{mySpaceRoute.label}</span>
                </Link>
              )}
              {nav.pillars.map((pillar) => {
                const Icon = pillar.icon
                const isActive = activePillar?.id === pillar.id

                return (
                  <Link
                    key={pillar.id}
                    to={pillar.defaultPath}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs whitespace-nowrap transition-all duration-150 ${
                      isActive
                        ? 'bg-brand-soft font-semibold text-brand'
                        : 'font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Icon
                      size={14}
                      aria-hidden="true"
                      className={isActive ? 'text-brand' : 'opacity-75'}
                    />
                    <span>{pillar.title}</span>
                  </Link>
                )
              })}
            </nav>
          </div>

          {/* Right: Search, Quick Action, Theme, Utilities, Notifications, Profile */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="hidden h-8.5 items-center gap-2 rounded-md border border-line bg-surface-subtle px-2.5 text-xs font-medium text-ink-secondary whitespace-nowrap transition-colors hover:border-line-input hover:bg-surface-muted hover:text-ink md:inline-flex"
              title="Search pages & actions (Ctrl+K)"
            >
              <Search size={13} aria-hidden="true" />
              <span>Search…</span>
              <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                ⌘K
              </kbd>
            </button>

            {/* Quick Action Dropdown */}
            {createItems.length > 0 && (
              <div className="relative" ref={quickRef}>
                <button
                  ref={quickButtonRef}
                  type="button"
                  onClick={() => setQuickOpen((o) => !o)}
                  className="tap-target inline-flex h-8.5 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-semibold text-white whitespace-nowrap shadow-2xs transition-all duration-150 hover:bg-brand-hover active:scale-[0.98]"
                  aria-expanded={quickOpen}
                  aria-haspopup="menu"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span className="hidden sm:inline">Create</span>
                  <ChevronDown size={13} aria-hidden="true" />
                </button>

                {quickOpen && (
                  <div
                    role="menu"
                    aria-label="Create"
                    onKeyDown={handleMenuKeys}
                    className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-lg border border-line bg-surface p-1 text-ink shadow-xl"
                  >
                    {createItems.map(({ label, icon: Icon, to }) => (
                      <button
                        key={label}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setQuickOpen(false)
                          navigate(to)
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-surface-muted"
                      >
                        <Icon size={14} className="text-brand" />
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              className="tap-target inline-flex h-8.5 w-8.5 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>

            <Link
              to="/help"
              className="tap-target hidden h-8.5 w-8.5 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:inline-flex"
              aria-label="Help & Support"
              title="Help & Support"
            >
              <LifeBuoy size={15} aria-hidden="true" />
            </Link>

            {can('settings.write') && (
              <Link
                to="/settings"
                className="tap-target hidden h-8.5 w-8.5 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:inline-flex"
                aria-label="Settings"
                title="Settings"
              >
                <Settings size={15} aria-hidden="true" />
              </Link>
            )}

            {can('notifications.read') && (
              <div className="text-ink-secondary [&_button]:text-ink-secondary [&_button:hover]:bg-surface-muted [&_button:hover]:text-ink">
                <NotificationBell />
              </div>
            )}

            <UserMenu />
          </div>
        </div>
      </div>

      {/* Tier 2: Contextual Sub-Navigation Tabs */}
      <div className="border-b border-line bg-canvas/85 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <nav
            aria-label={activePillar ? `${activePillar.title} tabs` : 'System tabs'}
            className="flex items-center gap-1 overflow-x-auto py-1.5"
          >
            {tierTwoItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `relative inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs whitespace-nowrap transition-all duration-150 ${
                      isActive
                        ? 'border border-line bg-surface font-semibold text-ink shadow-2xs'
                        : 'border border-transparent font-medium text-ink-secondary hover:bg-surface/70 hover:text-ink'
                    }`
                  }
                >
                  <Icon size={13} aria-hidden="true" className="opacity-80" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </nav>

          <span className="hidden font-mono text-[11px] tracking-tight text-ink-secondary md:inline">
            {activePillar
              ? activePillar.description
              : 'Notifications, company preferences, and diagnostics.'}
          </span>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          id="app-mobile-nav"
          ref={drawerRef}
          aria-label="All workspaces"
          className="space-y-4 border-b border-line bg-surface p-4 shadow-lg lg:hidden"
        >
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false)
              onOpenCommandPalette()
            }}
            className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface-subtle px-3.5 py-2.5 text-sm font-medium text-ink-secondary"
          >
            <Search size={16} />
            <span>Search pages &amp; actions…</span>
          </button>

          <div className="grid gap-2 sm:grid-cols-2">
            {nav.pillars.map((pillar) => {
              const Icon = pillar.icon
              const isActive = activePillar?.id === pillar.id
              return (
                <Link
                  key={pillar.id}
                  to={pillar.defaultPath}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                    isActive
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-surface-subtle text-ink'
                  }`}
                >
                  <Icon size={16} />
                  <span>{pillar.title}</span>
                </Link>
              )
            })}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {[...(employee ? [mySpaceRoute] : []), ...nav.utilities].map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </header>
  )
}

export default TopNav
