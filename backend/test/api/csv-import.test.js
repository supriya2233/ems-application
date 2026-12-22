import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { DEMO_PASSWORD, startApi } from './harness.js'
import { fileURLToPath } from 'node:url'

// CSV import: preview, errors, commit, permissions
// (Each check prints PASS/FAIL; the test fails if any did.)

let api
before(async () => { api = await startApi() })
after(async () => { await api.close() })

test('CSV import: preview, errors, commit, permissions', async () => {
  // End-to-end check of the CSV import against a throwaway demo server.

  const BASE = api.root
  const SAMPLES = fileURLToPath(new URL('../../../samples', import.meta.url))
  const PASSWORD = DEMO_PASSWORD

  let failures = 0
  const check = (label, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`)
    if (!ok) failures += 1
  }

  async function login(email) {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe' },
      body: JSON.stringify({ email, password: PASSWORD }),
    })
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    return (path, { method = 'GET', body } = {}) =>
      fetch(`${BASE}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'probe', cookie },
        body: body ? JSON.stringify(body) : undefined,
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
  }

  const admin = await login('neha.kapoor@acme-demo.in')
  const manager = await login('arjun.mehta@acme-demo.in')
  const employee = await login('priya.sharma@acme-demo.in')

  const good = readFileSync(`${SAMPLES}/employees-sample.csv`, 'utf8')
  const bad = readFileSync(`${SAMPLES}/employees-with-errors.csv`, 'utf8')

  // permissions
  check('manager cannot preview', (await manager('/employees/import/preview', { method: 'POST', body: { csv: good } })).status === 403)
  check('employee cannot import', (await employee('/employees/import', { method: 'POST', body: { csv: good } })).status === 403)
  const noCsrf = await fetch(`${BASE}/employees/import/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"csv":"x"}' })
  check('no X-Client-Id is refused', noCsrf.status === 401 || noCsrf.status === 403, noCsrf.status)

  const before = (await admin('/employees?limit=1000')).body
  const countBefore = before.total ?? before.data.length

  // errors file: preview shows report, commit refuses and saves nothing
  const badPreview = await admin('/employees/import/preview', { method: 'POST', body: { csv: bad } })
  check('bad file preview: 10 errors, 1 warning', badPreview.body.data?.summary?.withErrors === 10 && badPreview.body.data.summary.withWarnings === 1, JSON.stringify(badPreview.body.data?.summary))
  const badCommit = await admin('/employees/import', { method: 'POST', body: { csv: bad } })
  check('bad file import refused with 422 + report', badCommit.status === 422 && badCommit.body.code === 'IMPORT_INVALID' && badCommit.body.data?.rows?.length === 12)

  // good file
  const preview = await admin('/employees/import/preview', { method: 'POST', body: { csv: good } })
  check('sample preview ready, 50 people', preview.body.data?.summary?.ready === true && preview.body.data.summary.total === 50, preview.body.data?.summary?.message)
  const afterPreview = (await admin('/employees?limit=1000')).body
  check('preview saved nothing', (afterPreview.total ?? afterPreview.data.length) === countBefore)

  const commit = await admin('/employees/import', { method: 'POST', body: { csv: good } })
  check('import 201, 50 imported', commit.status === 201 && commit.body.data?.imported === 50, JSON.stringify(commit.body.data))
  const after = (await admin('/employees?limit=1000')).body
  const list = after.data
  check('50 more employees', (after.total ?? list.length) === countBefore + 50, `${countBefore} → ${after.total ?? list.length}`)

  const firstImported = list.find((e) => e.employeeId === commit.body.data.firstId)
  check('imported person is Active with initials and date', firstImported?.status === 'Active' && firstImported.initials?.length >= 1 && String(firstImported.joiningDate).startsWith('2018'), JSON.stringify(firstImported && { id: firstImported.employeeId, name: firstImported.name, status: firstImported.status, init: firstImported.initials, joined: firstImported.joiningDate }))
  const ids = list.map((e) => e.employeeId)
  check('employee IDs are unique', new Set(ids).size === ids.length)

  // same file again: every email now taken, nothing saved
  const again = await admin('/employees/import', { method: 'POST', body: { csv: good } })
  check('re-import refused: 50 emails already in EMS', again.status === 422 && again.body.data?.summary?.withErrors === 50)

  // one activity entry, one notification
  const activity = await admin('/activity?limit=5')
  const entries = activity.body.data || activity.body.items || []
  const importEntry = entries.find((e) => e.action === 'imported')
  check('one activity entry by Neha Kapoor', importEntry?.actor === 'Neha Kapoor' && /Imported 50 employees/.test(importEntry.summary), importEntry?.summary)
  const importedEntries = entries.filter((e) => e.action === 'imported' || (e.module === 'employees' && e.action === 'created'))
  check('no per-person "created" flood', importedEntries.length === 1, importedEntries.length)

  // broken CSV text and empty body
  check('unclosed quote → 400', (await admin('/employees/import/preview', { method: 'POST', body: { csv: 'name,email\n"oops,x' } })).status === 400)
  check('no csv → 400', (await admin('/employees/import/preview', { method: 'POST', body: {} })).status === 400)
  check('csv as object (operator) → 400', (await admin('/employees/import/preview', { method: 'POST', body: { csv: { $ne: 1 } } })).status === 400)

  assert.equal(failures, 0, `${failures} check(s) failed: see the FAIL lines above`)
})
