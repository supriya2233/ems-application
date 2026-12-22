import { Suspense, lazy } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'

import Layout from './components/layout/Layout'
import RouteTitle from './components/layout/RouteTitle'
import FeedbackProvider from './components/common/FeedbackProvider'
import LiveEventsProvider from './components/live/LiveEventsProvider'
import AuthProvider from './components/auth/AuthProvider'
import { homePathFor, useAuth } from './components/auth/authContext'
import { PageSkeleton } from './components/common/Skeleton'
import { permissionForPath } from './config/navigation'

/*
 * Pages are loaded on demand ("code splitting"): each one becomes
 * its own small file that the browser downloads the first time the
 * page is opened, instead of one big file up front. <Suspense> in
 * Layout.jsx shows "Loading page…" during that first download.
 */
const Landing = lazy(() => import('./pages/Landing'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Employees = lazy(() => import('./pages/Employees'))
const EmployeeProfile = lazy(() => import('./pages/EmployeeProfile'))
const Departments = lazy(() => import('./pages/Departments'))
const Tasks = lazy(() => import('./pages/Tasks'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Attendance = lazy(() => import('./pages/Attendance'))
const LeaveManagement = lazy(() => import('./pages/LeaveManagement'))
const Payroll = lazy(() => import('./pages/Payroll'))
const Recruitment = lazy(() => import('./pages/Recruitment'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const Offboarding = lazy(() => import('./pages/Offboarding'))
const Performance = lazy(() => import('./pages/Performance'))
const Documents = lazy(() => import('./pages/Documents'))
const Assets = lazy(() => import('./pages/Assets'))
const Calendar = lazy(() => import('./pages/Calendar'))
const Announcements = lazy(() => import('./pages/Announcements'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Activity = lazy(() => import('./pages/Activity'))
const Reports = lazy(() => import('./pages/Reports'))
const Settings = lazy(() => import('./pages/Settings'))
const Help = lazy(() => import('./pages/Help'))
const Login = lazy(() => import('./pages/Login'))
const MySpace = lazy(() => import('./pages/MySpace'))
const Users = lazy(() => import('./pages/Users'))

// path → page. Paths must match config/navigation.js.
const routes = [
  ['/dashboard', Dashboard],
  ['/approvals', Approvals],
  ['/employees', Employees],
  ['/employees/:employeeId', EmployeeProfile],
  ['/departments', Departments],
  ['/tasks', Tasks],
  ['/analytics', Analytics],
  ['/attendance', Attendance],
  ['/leave', LeaveManagement],
  ['/payroll', Payroll],
  ['/recruitment', Recruitment],
  ['/onboarding', Onboarding],
  ['/offboarding', Offboarding],
  ['/performance', Performance],
  ['/documents', Documents],
  ['/assets', Assets],
  ['/calendar', Calendar],
  ['/announcements', Announcements],
  ['/notifications', Notifications],
  ['/activity', Activity],
  ['/reports', Reports],
  ['/settings', Settings],
  ['/users', Users],
  ['/help', Help],
  ['/me', MySpace],
]

const fullPageLoading = <p className="ui-loading page-loading" role="status">Loading…</p>

/*
 * The workspace needs a signed-in person. Signed out: the sign-in
 * page (or first-run setup) shows in place of the page, so after
 * signing in they are where they wanted to be. A page their role
 * can't open sends them to their own start page; the server refuses
 * those requests anyway (backend/src/services/permissions.js).
 */
function RequireAuth() {
  const { status, session, can } = useAuth()
  const { pathname } = useLocation()

  if (status === 'loading') return <PageSkeleton />
  if (status === 'signed-out') {
    return (
      <Suspense fallback={fullPageLoading}>
        <Login />
      </Suspense>
    )
  }

  const permission = permissionForPath(pathname)
  if (permission && !can(permission)) {
    const home = homePathFor(session)
    return <Navigate to={home === pathname ? '/help' : home} replace />
  }

  // One live stream per signed-in person; a different person gets a
  // fresh one (key), so nobody sees the previous person's updates.
  return (
    <LiveEventsProvider key={session.user.id}>
      <Layout />
    </LiveEventsProvider>
  )
}

function App() {
  return (
    <FeedbackProvider>
      <AuthProvider>
        <BrowserRouter>
          <RouteTitle />
          <Routes>
            <Route
              path="/"
              element={
                <Suspense fallback={fullPageLoading}>
                  <Landing />
                </Suspense>
              }
            />

            <Route element={<RequireAuth />}>
              {routes.map(([path, Page]) => (
                <Route key={path} path={path} element={<Page />} />
              ))}
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </FeedbackProvider>
  )
}

export default App
