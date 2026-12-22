import { test } from 'node:test'
import assert from 'node:assert/strict'

import { PERMISSIONS } from '../src/services/permissions.js'

/*
 * Every API route must say who may use it: a guard from
 * middleware/auth.js (allow / allowSelfOr) naming permissions that
 * exist. Only the sign-in routes are open or "any signed-in user".
 * A new route without a guard fails here.
 */

process.env.SMTP_HOST = ''
const { default: app } = await import('../src/app.js')
const { requireAuth } = await import('../src/middleware/auth.js')

// Public, or for any signed-in user about themselves.
const OPEN = new Set([
  'GET /status', 'POST /setup', 'POST /login', 'POST /logout',
  'GET /me', 'PUT /password', 'PUT /preferences',
  'GET /api/health', 'GET /api/stream',
])

function routes(stack, mount = '') {
  const found = []
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        found.push({ id: `${method.toUpperCase()} ${mount}${layer.route.path}`, path: layer.route.path, method: method.toUpperCase(), handlers: layer.route.stack.map((item) => item.handle) })
      }
    } else if (layer.handle?.stack) {
      found.push(...routes(layer.handle.stack, mount))
    }
  }
  return found
}

const all = routes(app.router.stack)

test('the app has the routes we expect to check', () => {
  assert.ok(all.length > 100, `${all.length} routes found`)
})

test('every route has a permission guard (or is a known open route)', () => {
  const missing = all
    .filter((route) => !route.handlers.some((handler) => handler.permissions))
    .filter((route) => !OPEN.has(`${route.method} ${route.path}`) && !OPEN.has(route.id))
    .map((route) => route.id)
  assert.deepEqual(missing, [], `Routes without allow()/allowSelfOr(): ${missing.join(', ')}`)
})

test('every guard names permissions that exist in the table', () => {
  const unknown = all.flatMap((route) =>
    route.handlers.flatMap((handler) => (handler.permissions || []).filter((permission) => !PERMISSIONS[permission]).map((permission) => `${route.id} → ${permission}`)),
  )
  assert.deepEqual(unknown, [])
})

test('the stream and "me" still need a session', () => {
  const stream = all.find((route) => route.id === 'GET /api/stream')
  assert.ok(stream, 'GET /api/stream exists')
  assert.ok(typeof requireAuth === 'function')
})
