import {
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  FileChartColumn,
  FileText,
  Handshake,
  History,
  Inbox,
  IndianRupee,
  KeyRound,
  Laptop,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  Megaphone,
  Plane,
  Settings,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react'

/*
 * Single source of truth for the app's 6-pillar Information Architecture.
 *
 * - Sidebar renders the 6 top-level pillars (each linking to its default route).
 * - Layout renders the active pillar's sub-tabs horizontally above the page.
 * - Header renders utility routes (Notifications, Settings, Help) as icon buttons.
 * - CommandPalette searches all items via navigationGroups.
 */
export const navigationPillars = [
  {
    id: 'overview',
    title: 'Overview',
    description: 'Daily pulse, action inbox, and team tasks.',
    icon: LayoutDashboard,
    defaultPath: '/dashboard',
    items: [
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.read' },
      { label: 'Approvals', path: '/approvals', icon: Inbox, permission: 'approvals.read' },
      { label: 'Tasks', path: '/tasks', icon: ListChecks, permission: 'tasks.read' },
    ],
  },
  {
    id: 'people',
    title: 'People',
    description: 'Employee directory, org structure, and reviews.',
    icon: Users,
    defaultPath: '/employees',
    items: [
      { label: 'Directory', path: '/employees', icon: Users, permission: 'employees.read' },
      { label: 'Departments', path: '/departments', icon: Building2, permission: 'departments.read' },
      { label: 'Performance', path: '/performance', icon: TrendingUp, permission: 'performance.read' },
    ],
  },
  {
    id: 'lifecycle',
    title: 'Lifecycle',
    description: 'Hire-to-retire workflows: recruiting, onboarding, exit.',
    icon: Handshake,
    defaultPath: '/recruitment',
    items: [
      { label: 'Recruitment', path: '/recruitment', icon: BriefcaseBusiness, permission: 'recruitment.read' },
      { label: 'Onboarding', path: '/onboarding', icon: Handshake, permission: 'onboarding.read' },
      { label: 'Offboarding', path: '/offboarding', icon: LogOut, permission: 'offboarding.read' },
    ],
  },
  {
    id: 'time-pay',
    title: 'Time & Pay',
    description: 'Leave requests, attendance sheets, payroll, and holidays.',
    icon: IndianRupee,
    defaultPath: '/leave',
    items: [
      { label: 'Leave', path: '/leave', icon: Plane, permission: 'leave.read' },
      { label: 'Attendance', path: '/attendance', icon: CalendarCheck, permission: 'attendance.read' },
      { label: 'Payroll', path: '/payroll', icon: IndianRupee, permission: 'payroll.read' },
      { label: 'Calendar', path: '/calendar', icon: CalendarDays, permission: 'leave.read' },
    ],
  },
  {
    id: 'workplace',
    title: 'Workplace',
    description: 'Compliance documents, company assets, and announcements.',
    icon: Laptop,
    defaultPath: '/documents',
    items: [
      { label: 'Documents', path: '/documents', icon: FileText, permission: 'documents.read' },
      { label: 'Assets', path: '/assets', icon: Laptop, permission: 'assets.read' },
      { label: 'Announcements', path: '/announcements', icon: Megaphone, permission: 'announcements.read' },
    ],
  },
  {
    id: 'insights',
    title: 'Insights',
    description: 'Visual analytics, CSV/PDF reports, and audit logs.',
    icon: ChartColumn,
    defaultPath: '/analytics',
    items: [
      { label: 'Analytics', path: '/analytics', icon: ChartColumn, permission: 'analytics.read' },
      { label: 'Reports', path: '/reports', icon: FileChartColumn, permission: 'reports.read' },
      { label: 'Activity Log', path: '/activity', icon: History, permission: 'activity.read' },
    ],
  },
]

export const utilityRoutes = [
  { label: 'Notifications', path: '/notifications', icon: Bell, permission: 'notifications.read' },
  { label: 'Settings', path: '/settings', icon: Settings, permission: 'settings.write' },
  { label: 'Users & access', path: '/users', icon: KeyRound, permission: 'users.manage' },
  { label: 'Help & Support', path: '/help', icon: LifeBuoy },
]

// "My space": everyone with an employee record (employees start here).
export const mySpaceRoute = { label: 'My space', path: '/me', icon: UserRound }

// Used by CommandPalette to index every route in the app.
export const navigationGroups = [
  ...navigationPillars.map((pillar) => ({
    title: pillar.title,
    items: pillar.items,
  })),
  {
    title: 'System',
    items: utilityRoutes,
  },
]

/*
 * Only what this person may open. `can` comes from useAuth(); an
 * item without a permission is open to everyone signed in.
 * Pillars with nothing left are dropped, and a pillar's link goes to
 * its first item the person can open.
 */
export function visibleNavigation(can, { hasEmployee = false } = {}) {
  const allowed = (item) => !item.permission || can(item.permission)

  const pillars = navigationPillars
    .map((pillar) => ({ ...pillar, items: pillar.items.filter(allowed) }))
    .filter((pillar) => pillar.items.length > 0)
    .map((pillar) => ({
      ...pillar,
      defaultPath: pillar.items.some((item) => item.path === pillar.defaultPath) ? pillar.defaultPath : pillar.items[0].path,
    }))

  const utilities = utilityRoutes.filter(allowed)
  const groups = [
    ...(hasEmployee ? [{ title: 'Me', items: [mySpaceRoute] }] : []),
    ...pillars.map((pillar) => ({ title: pillar.title, items: pillar.items })),
    { title: 'System', items: utilities },
  ]

  return { pillars, utilities, groups }
}

/* The permission a path needs (null: any signed-in person). */
export function permissionForPath(pathname) {
  if (pathname === mySpaceRoute.path) return null
  for (const item of [...navigationPillars.flatMap((pillar) => pillar.items), ...utilityRoutes]) {
    if (pathname === item.path || pathname.startsWith(`${item.path}/`)) return item.permission || null
  }
  return null
}

/*
 * Finds the active pillar and item for a URL path.
 * Nested routes (e.g. /employees/123) match their parent item.
 */
export function getNavigationMatch(pathname) {
  for (const pillar of navigationPillars) {
    for (const item of pillar.items) {
      if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
        return {
          pillar,
          group: { title: pillar.title },
          item,
        }
      }
    }
  }

  for (const item of [...utilityRoutes, mySpaceRoute]) {
    if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
      return {
        pillar: null,
        group: { title: 'System' },
        item,
      }
    }
  }

  return null
}
