/*
 * Starts the real app (src/app.js) against a fresh copy of the seeded
 * test database, on a free port. One per test file:
 *
 *   const api = await startApi({ env: { SMTP_HOST: '…' } })
 *   const admin = await api.login('neha.kapoor@acme-demo.in')
 *   const { status, body } = await admin('/leaves', { method: 'POST', body: {…} })
 *   await api.close()
 */
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'

export const DEMO_PASSWORD = 'ems-demo-2026' // the demo company's logins (documented in the README)
export const ADMIN = 'neha.kapoor@acme-demo.in'
export const MANAGER = 'arjun.mehta@acme-demo.in'
export const EMPLOYEE = 'priya.sharma@acme-demo.in'

/* Waits for listeners that run after the response (activity, email). */
export const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms))

async function copyTemplate(base, name) {
  const conn = await mongoose.createConnection(base).asPromise()
  const from = conn.useDb('ems_demo_template', { useCache: false }).db
  const to = conn.useDb(name, { useCache: false }).db
  for (const { name: collection } of await from.listCollections().toArray()) {
    const docs = await from.collection(collection).find().toArray()
    if (docs.length) await to.collection(collection).insertMany(docs)
  }
  await conn.close()
}

export async function startApi({ env = {} } = {}) {
  const base = process.env.EMS_TEST_MONGO
  if (!base) throw new Error('Run the API tests with `npm run test:api` (it starts the test database)')

  const name = `ems_demo_test_${randomUUID().slice(0, 8)}`
  await copyTemplate(base, name)
  const url = new URL(base)
  url.pathname = `/${name}`

  Object.assign(process.env, {
    MONGO_URI: url.toString(),
    AUTH_SECRET: 'test-secret-that-is-long-enough-0123456789',
    NODE_ENV: 'test',
    SMTP_HOST: '',
    ...env,
  })

  // Imported only now, so it reads the environment set above.
  const { default: app } = await import('../../src/app.js')
  await mongoose.connect(url.toString())
  // The copy has data but no indexes yet; mongoose builds them in the
  // background. Wait, so unique rules (IDs, emails) hold from the first test.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  const root = `http://127.0.0.1:${server.address().port}/api`

  const request = (cookie = '') => (path, { method = 'GET', body, headers = {} } = {}) =>
    fetch(`${root}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'api-test', ...(cookie && { cookie }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(async (response) => ({ status: response.status, body: await response.json().catch(() => ({})) }))

  async function login(email, password = DEMO_PASSWORD) {
    const response = await fetch(`${root}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'api-test' },
      body: JSON.stringify({ email, password }),
    })
    if (!response.ok) throw new Error(`Login failed for ${email}: ${response.status}`)
    const cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
    return request(cookie)
  }

  return {
    root,
    anonymous: request(),
    login,
    db: () => mongoose.connection.db,
    async close() {
      const { closeAllClients } = await import('../../src/services/liveStream.js')
      closeAllClients()
      server.closeAllConnections?.()
      await new Promise((resolve) => server.close(resolve))
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    },
  }
}
