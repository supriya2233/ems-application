import { apiRequest } from './apiClient'

/* Sign-in and the current session (see backend/src/routes/authRoutes.js). */

// → { needsSetup, signedIn }
export const getAuthStatus = async () => (await apiRequest('/auth/status')).data

// → { user, permissions, employee } or throws (status 401 when signed out)
export const getSession = async () => (await apiRequest('/auth/me')).data

export const signIn = async (email, password) =>
  (await apiRequest('/auth/login', { method: 'POST', body: { email, password } })).data

// First run only: creates the first admin and signs them in.
export const setupFirstAdmin = async ({ name, email, password }) =>
  (await apiRequest('/auth/setup', { method: 'POST', body: { name, email, password } })).data

export const signOut = () => apiRequest('/auth/logout', { method: 'POST', body: {} })

export const changePassword = (currentPassword, newPassword) =>
  apiRequest('/auth/password', { method: 'PUT', body: { currentPassword, newPassword } })

/* Email notifications on/off for your own login → the new session */
export const setEmailNotifications = async (emailNotifications) => {
  const result = await apiRequest('/auth/preferences', { method: 'PUT', body: { emailNotifications } })
  return { data: result.data, message: result.message }
}
