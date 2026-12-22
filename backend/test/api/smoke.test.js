import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { ADMIN, startApi } from './harness.js'

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('health answers and the seeded company is there', async () => {
  const health = await api.anonymous('/health')
  assert.equal(health.status, 200)
  const admin = await api.login(ADMIN)
  const people = await admin('/employees?limit=100')
  assert.equal(people.status, 200)
  assert.ok(people.body.data.length >= 15, `${people.body.data.length} employees`)
})
