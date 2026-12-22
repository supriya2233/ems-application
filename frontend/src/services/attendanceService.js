import { API_BASE } from './apiClient'

const API_URL = `${API_BASE}/attendance`

/* getAttendance({ date: '2026-10-05' }) or ({ from, to }): only those days. */
export const getAttendance = async (filters = {}) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString()
  const response = await fetch(query ? `${API_URL}?${query}` : API_URL)

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message || 'Failed to fetch attendance',
    )
  }

  return result.data
}

export const createAttendance = async (attendance) => {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(attendance),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message || 'Failed to mark attendance',
    )
  }

  return result.data
}

export const updateAttendance = async (
  id,
  attendance,
) => {
  const response = await fetch(`${API_URL}/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(attendance),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to update attendance',
    )
  }

  return result.data
}

export const deleteAttendance = async (id) => {
  const response = await fetch(`${API_URL}/${id}`, {
    method: 'DELETE',
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.message ||
        'Failed to delete attendance',
    )
  }

  return result
}