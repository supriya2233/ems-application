import test from 'node:test'
import assert from 'node:assert/strict'

import {
  PERMISSIONS,
  can,
  canReadModule,
  hiddenModules,
  ownEmployeeId,
  permissionsFor,
  visibleEvent,
} from '../src/services/permissions.js'
import { ACTIVITY_MODULES } from '../src/services/describe.js'
import { ROLES } from '../src/services/authRules.js'

const admin = { _id: 'a', role: 'admin', name: 'Admin' }
const manager = { _id: 'm', role: 'manager', name: 'Arjun', employeeId: 'EMP001' }
const employee = { _id: 'e', role: 'employee', name: 'Priya', employeeId: 'EMP002' }

test('every permission names only known roles, and admins have them all', () => {
  for (const [permission, roles] of Object.entries(PERMISSIONS)) {
    assert.ok(roles.length > 0, permission)
    roles.forEach((role) => assert.ok(ROLES.includes(role), `${permission}: ${role}`))
    assert.ok(roles.includes('admin'), `${permission} must include admin`)
  }
  assert.deepEqual(permissionsFor(admin), Object.keys(PERMISSIONS))
})

test('managers: no payroll, settings changes, user management or deletes', () => {
  for (const permission of ['payroll.read', 'payroll.write', 'settings.write', 'users.manage', 'leave.delete', 'tasks.delete', 'employees.write']) {
    assert.equal(can(manager, permission), false, permission)
  }
  for (const permission of ['leave.decide', 'tasks.write', 'performance.write', 'attendance.write', 'employees.read', 'reports.read']) {
    assert.equal(can(manager, permission), true, permission)
  }
})

test('employees: only announcements and settings to read; the rest is their own', () => {
  assert.deepEqual(permissionsFor(employee), ['announcements.read', 'settings.read'])
  assert.equal(can(employee, 'leave.read'), false)
})

test('no user, no unknown role, no access', () => {
  assert.equal(can(null, 'leave.read'), false)
  assert.equal(can({ role: 'superuser' }, 'leave.read'), false)
  assert.throws(() => can(admin, 'made.up'), /Unknown permission/)
})

test('ownEmployeeId: everyone, own records, or refused', () => {
  assert.equal(ownEmployeeId(admin, 'leave.read'), null)
  assert.equal(ownEmployeeId(manager, 'leave.read'), null)
  assert.equal(ownEmployeeId(employee, 'leave.read'), 'EMP002')
  assert.throws(() => ownEmployeeId({ role: 'employee' }, 'leave.read'), (error) => error.status === 403)
  // A manager has no payroll access but may see their own payslips.
  assert.equal(ownEmployeeId(manager, 'payroll.read'), 'EMP001')
})

test('hidden activity modules per role', () => {
  assert.deepEqual(hiddenModules(admin, ACTIVITY_MODULES), [])
  assert.deepEqual(hiddenModules(manager, ACTIVITY_MODULES), ['payroll', 'users'])
  assert.equal(canReadModule(manager, 'leave'), true)
})

test('live stream: admins get everything unchanged', () => {
  const event = { module: 'payroll', type: 'payroll.generated', summary: 'Generated payroll' }
  assert.equal(visibleEvent(admin, 'activity', event), event)
  assert.equal(visibleEvent(admin, 'notification', event), event)
})

test('live stream: managers get no payroll events', () => {
  assert.equal(visibleEvent(manager, 'activity', { module: 'payroll' }), null)
  assert.equal(visibleEvent(manager, 'notification', { type: 'payroll.generated' }), null)
  assert.ok(visibleEvent(manager, 'activity', { module: 'leave' }))
  assert.ok(visibleEvent(manager, 'notification', { type: 'leave.requested' }))
})

test('live stream: employees get only their own events, without summaries', () => {
  const own = { id: '1', module: 'leave', type: 'leave.approved', employeeId: 'EMP002', summary: 'Approved Priya’s leave', clientId: 't' }
  const sent = visibleEvent(employee, 'activity', own)
  assert.equal(sent.module, 'leave')
  assert.equal(sent.summary, undefined)

  assert.equal(visibleEvent(employee, 'activity', { ...own, employeeId: 'EMP009' }), null)
  assert.ok(visibleEvent(employee, 'activity', { module: 'announcements', employeeId: '' }))
  assert.equal(visibleEvent(employee, 'notification', { type: 'leave.approved' }), null)
  assert.equal(visibleEvent(null, 'activity', own), null)
})
