import { createContext, useContext } from 'react'

/*
 * The signed-in person, from <AuthProvider>.
 *
 *   const { user, employee, can, signOut } = useAuth()
 *   can('payroll.read')   permissions come from the server
 *                         (backend/src/services/permissions.js), so
 *                         the screen hides exactly what the API refuses
 */
export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/* Where each role starts after signing in. */
export const homePathFor = (session) =>
  session?.permissions?.includes('dashboard.read') ? '/dashboard' : '/me'
