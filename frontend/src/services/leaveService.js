import { apiRequest, API_BASE } from './apiClient'

const API_URL = `${API_BASE}/leaves`

/* getLeaves({ from: '2026-01-01', to: '2026-12-31' }): leave overlapping those days. */
export const getLeaves = async (filters = {}) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString()
  const response = await fetch(query ? `${API_URL}?${query}` : API_URL)

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to fetch leave requests',
    )
  }

  return result.data
}

export const createLeave = async (leave) => {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(leave),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to submit leave request',
    )
  }

  return result.data
}

export const updateLeave = async (
  id,
  leave,
) => {
  const response = await fetch(
    `${API_URL}/${id}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(leave),
    },
  )

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to update leave request',
    )
  }

  return result.data
}

export const deleteLeave = async (id) => {
  const response = await fetch(
    `${API_URL}/${id}`,
    {
      method: 'DELETE',
    },
  )

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to delete leave request',
    )
  }

  return result
}

// Working days, balance and warnings for a request being filled in.
// Nothing is saved. → { days, balance, warnings, error }
export const previewLeave = async (request) =>
  (await apiRequest('/leaves/preview', { method: 'POST', body: request })).data

// → [{ type, allowance, used, pending, remaining }]
export const getLeaveBalances = async (employeeId, year = new Date().getFullYear()) =>
  (await apiRequest(`/leaves/balances/${encodeURIComponent(employeeId)}?year=${year}`)).data

// → { teamSize, othersOff, message }
export const getLeaveCoverage = async (id) =>
  (await apiRequest(`/leaves/${id}/coverage`)).data

// Decisions have their own endpoints (a plain edit can't change the status).
export const approveLeave = async (id) => (await apiRequest(`/leaves/${id}/approve`, { method: 'POST', body: {} })).data

export const rejectLeave = async (id, note = '') =>
  (await apiRequest(`/leaves/${id}/reject`, { method: 'POST', body: { note } })).data

// An employee can withdraw their own pending request the same way.
export const cancelLeave = async (id) => (await apiRequest(`/leaves/${id}/cancel`, { method: 'POST', body: {} })).data
