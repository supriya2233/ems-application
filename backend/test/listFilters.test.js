import { test } from 'node:test'
import assert from 'node:assert/strict'

import { onDays, overlapping, readDayRange } from '../src/services/listFilters.js'

const day = (key) => new Date(`${key}T00:00:00Z`)

test('readDayRange: one day, a range, or nothing', () => {
  assert.deepEqual(readDayRange({ date: '2026-10-05' }), { from: day('2026-10-05'), to: day('2026-10-05') })
  assert.deepEqual(readDayRange({ from: '2026-10-01', to: '2026-10-31' }), { from: day('2026-10-01'), to: day('2026-10-31') })
  assert.equal(readDayRange({}), null)
  assert.equal(readDayRange({ page: '2' }), null)
})

test('readDayRange refuses bad input with a 400', () => {
  for (const query of [
    { date: '5 Oct' },
    { date: '2026-02-30' },
    { from: '2026-10-01' },
    { from: '2026-10-31', to: '2026-10-01' },
    { from: '2020-01-01', to: '2026-01-01' },
    { date: { $gt: '' } },
  ]) {
    assert.throws(() => readDayRange(query), (error) => error.statusCode === 400 || error.status === 400, JSON.stringify(query))
  }
})

test('onDays and overlapping build the queries', () => {
  const range = readDayRange({ from: '2026-10-01', to: '2026-10-31' })
  assert.deepEqual(onDays(range), { date: { $gte: range.from, $lte: range.to } })
  assert.deepEqual(overlapping(range), { from: { $lte: range.to }, to: { $gte: range.from } })
  assert.deepEqual(onDays(null), {})
  assert.deepEqual(overlapping(null), {})
})
