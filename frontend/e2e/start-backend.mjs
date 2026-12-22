/*
 * The backend for `npm run e2e`: rebuild the demo company in the e2e
 * database, then start the API. The seed runs its own temporary
 * backend on another port, so Playwright only sees this one as ready.
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../../backend', import.meta.url))

const run = (script, env) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: backend, env: { ...process.env, ...env }, stdio: 'inherit' })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${script} exited with ${code}`))))
  })

await run('scripts/seed-demo.js', { DEMO_PORT: process.env.E2E_SEED_PORT || '5157' })
await run('scripts/demo-server.js', {}) // keeps running until Playwright stops it
