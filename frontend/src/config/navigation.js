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
  Laptop,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  Megaphone,
  Plane,
  Settings,
  TrendingUp,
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
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { label: 'Approvals', path: '/approvals', icon: Inbox },
      { label: 'Tasks', path: '/tasks', icon: ListChecks },
    ],
  },
  {
    id: 'people',
    title: 'People',
    description: 'Employee directory, org structure, and reviews.',
    icon: Users,
    defaultPath: '/employees',
    items: [
      { label: 'Directory', path: '/employees', icon: Users },
      { label: 'Departments', path: '/departments', icon: Building2 },
      { label: 'Performance', path: '/performance', icon: TrendingUp },
    ],
  },
  {
    id: 'lifecycle',
    title: 'Lifecycle',
    description: 'Hire-to-retire workflows: recruiting, onboarding, exit.',
    icon: Handshake,
    defaultPath: '/recruitment',
    items: [
      { label: 'Recruitment', path: '/recruitment', icon: BriefcaseBusiness },
      { label: 'Onboarding', path: '/onboarding', icon: Handshake },
      { label: 'Offboarding', path: '/offboarding', icon: LogOut },
    ],
  },
  {
    id: 'time-pay',
    title: 'Time & Pay',
    description: 'Leave requests, attendance sheets, payroll, and holidays.',
    icon: IndianRupee,
    defaultPath: '/leave',
    items: [
      { label: 'Leave', path: '/leave', icon: Plane },
      { label: 'Attendance', path: '/attendance', icon: CalendarCheck },
      { label: 'Payroll', path: '/payroll', icon: IndianRupee },
      { label: 'Calendar', path: '/calendar', icon: CalendarDays },
    ],
  },
  {
    id: 'workplace',
    title: 'Workplace',
    description: 'Compliance documents, company assets, and announcements.',
    icon: Laptop,
    defaultPath: '/documents',
    items: [
      { label: 'Documents', path: '/documents', icon: FileText },
      { label: 'Assets', path: '/assets', icon: Laptop },
      { label: 'Announcements', path: '/announcements', icon: Megaphone },
    ],
  },
  {
    id: 'insights',
    title: 'Insights',
    description: 'Visual analytics, CSV/PDF reports, and audit logs.',
    icon: ChartColumn,
    defaultPath: '/analytics',
    items: [
      { label: 'Analytics', path: '/analytics', icon: ChartColumn },
      { label: 'Reports', path: '/reports', icon: FileChartColumn },
      { label: 'Activity Log', path: '/activity', icon: History },
    ],
  },
]

export const utilityRoutes = [
  { label: 'Notifications', path: '/notifications', icon: Bell },
  { label: 'Settings', path: '/settings', icon: Settings },
  { label: 'Help & Support', path: '/help', icon: LifeBuoy },
]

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

  for (const item of utilityRoutes) {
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
