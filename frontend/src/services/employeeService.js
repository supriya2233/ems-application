import { API_BASE, apiRequest } from './apiClient'

const API_URL = `${API_BASE}/employees`

export const getEmployees = async () => {
  const response = await fetch(API_URL)

  if (!response.ok) {
    throw new Error('Failed to fetch employees')
  }

  const result = await response.json()

  return result.data
}

export const createEmployee = async (employee) => {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(employee),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.message || 'Failed to create employee')
  }

  return result.data
}

export const updateEmployee = async (id, employee) => {
  const response = await fetch(`${API_URL}/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(employee),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.message || 'Failed to update employee')
  }

  return result.data
}

/*
 * Only works for a record with no history; otherwise the error has
 * code 'HAS_HISTORY' and the person should be archived instead.
 */
export const deleteEmployee = (id) => apiRequest(`/employees/${id}`, { method: 'DELETE' })

// Inactive without the offboarding checklist (no assets held); their login is switched off.
export const archiveEmployee = async (id) => (await apiRequest(`/employees/${id}/archive`, { method: 'POST', body: {} })).data

// Inactive → Active again.
export const restoreEmployee = async (id) => (await apiRequest(`/employees/${id}/restore`, { method: 'POST', body: {} })).data

/*
 * Everything about one employee from every module (Employee 360°).
 * `id` can be the employee ID (EMP001) or the database _id.
 */
export const getEmployeeOverview = async (id) => {
  const response = await fetch(`${API_URL}/${encodeURIComponent(id)}/overview`)

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.message || 'Failed to load employee')
  }

  return result.data
}

// CSV import: the file's text is sent as JSON. Preview saves nothing.
export const previewEmployeeImport = async (csv) =>
  (await apiRequest('/employees/import/preview', { method: 'POST', body: { csv } })).data

// Saves every row or none; an invalid file throws with error.data = the report.
export const importEmployees = async (csv) =>
  (await apiRequest('/employees/import', { method: 'POST', body: { csv } })).data

/* PUT /api/employees/:employeeId/contact: phone, address, emergency contact. */
export const updateContactDetails = async (employeeId, details) => {
  const result = await apiRequest(`/employees/${encodeURIComponent(employeeId)}/contact`, { method: 'PUT', body: details })
  return { data: result.data, message: result.message }
}
