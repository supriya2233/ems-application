import { apiRequest } from './apiClient'

/* Logins and roles (admins only). */

export const getUsers = async () => (await apiRequest('/users')).data

// { name, email, role, employeeId?, password }
export const createUser = async (user) => (await apiRequest('/users', { method: 'POST', body: user })).data

// { name?, email?, role?, employeeId?, active?, password? }
export const updateUser = async (id, changes) =>
  (await apiRequest(`/users/${id}`, { method: 'PUT', body: changes })).data
