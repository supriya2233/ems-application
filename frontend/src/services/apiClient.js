/*
 * One place for the backend address, plus an ID for this browser tab.
 *
 * Every request to the API carries the header `X-Client-Id`. When
 * this tab saves something, the server tags the resulting live
 * event with that ID, so this tab can skip the "someone changed
 * something" toast for its own action (it already shows "Saved").
 * The server also requires it on every change: another website
 * can't add it, so it can't make changes with your session.
 *
 * The session is an httpOnly cookie, sent with `credentials:
 * 'include'`. When the server answers 401 (signed out elsewhere, the
 * session expired, the account was switched off) the
 * `ems:signed-out` event fires and the app shows the sign-in screen.
 */
// Override with VITE_API_URL (e.g. to point at a demo backend);
// see the README. Without it, the usual local backend is used.
export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

export const SIGNED_OUT_EVENT = 'ems:signed-out'

export const CLIENT_ID =
  globalThis.crypto?.randomUUID?.() ??
  `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`

/*
 * The older service files call fetch() directly. Instead of editing
 * all of them, wrap fetch once: requests to our API get the header,
 * anything else passes through untouched.
 */
export function installClientIdHeader() {
  if (window.fetch.emsClientId) return

  const originalFetch = window.fetch.bind(window)

  const fetchWithClientId = (input, init = {}) => {
    const url = typeof input === 'string' ? input : (input?.url ?? String(input))

    if (!url.startsWith(API_BASE)) {
      return originalFetch(input, init)
    }

    const headers = new Headers(
      init.headers || (input instanceof Request ? input.headers : undefined),
    )
    headers.set('X-Client-Id', CLIENT_ID)

    return originalFetch(input, { ...init, headers, credentials: 'include' }).then((response) => {
      // Not for the sign-in calls themselves: a wrong password is a 401 too.
      if (response.status === 401 && !url.startsWith(`${API_BASE}/auth/`)) {
        window.dispatchEvent(new CustomEvent(SIGNED_OUT_EVENT))
      }
      return response
    })
  }

  fetchWithClientId.emsClientId = true
  window.fetch = fetchWithClientId
}

/* Small helper for the newer service files. */
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })

  const result = await response.json().catch(() => ({}))

  if (!response.ok) {
    const error = new Error(result.message || `Request failed (${response.status})`)
    error.status = response.status
    error.code = result.code // e.g. HAS_HISTORY
    error.data = result.data // e.g. the import report with IMPORT_INVALID
    throw error
  }

  return result
}
