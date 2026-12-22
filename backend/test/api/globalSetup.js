/*
 * Runs once before the API tests (node --test-global-setup):
 * a private MongoDB (mongodb-memory-server, one-node replica set so
 * transactions work), filled once with the demo company through the
 * real API (scripts/seed-demo.js). Each test file then works on its
 * own copy of that database (see harness.js), so files never meet.
 * Nothing here touches "ems" or "ems_demo".
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

let replSet

export async function globalSetup() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } })
  const base = replSet.getUri() // mongodb://127.0.0.1:port/?replicaSet=…
  const url = new URL(base)
  process.env.EMS_TEST_MONGO = base

  url.pathname = '/ems_demo_template'
  const backend = fileURLToPath(new URL('../..', import.meta.url))
  const output = []
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/seed-demo.js'], {
      cwd: backend,
      env: { ...process.env, DEMO_MONGO_URI: url.toString(), DEMO_PORT: '5199', SMTP_HOST: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (chunk) => output.push(chunk))
    child.stderr.on('data', (chunk) => output.push(chunk))
    child.on('exit', resolve)
  })
  if (code !== 0) {
    await replSet.stop()
    throw new Error(`Seeding the test database failed:\n${Buffer.concat(output).toString()}`)
  }
}

export async function globalTeardown() {
  await replSet?.stop()
}
