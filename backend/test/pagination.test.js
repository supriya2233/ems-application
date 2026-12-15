import test from 'node:test'
import assert from 'node:assert/strict'
import { HARD_CAP, MAX_LIMIT, readPaging } from '../src/services/pagination.js'
import { escapeRegex } from '../src/services/activityQuery.js'

test('paging: no ?page/?limit keeps the old "everything" response, capped', () => {
  assert.deepEqual(readPaging({}), { paged: false, page: 1, limit: HARD_CAP, skip: 0 })
})

test('paging: page and limit become skip/limit, limit is capped', () => {
  assert.deepEqual(readPaging({ page: '3', limit: '20' }), { paged: true, page: 3, limit: 20, skip: 40 })
  assert.equal(readPaging({ limit: '99999' }).limit, MAX_LIMIT)
  assert.deepEqual(readPaging({ page: '-2', limit: 'abc' }), readPaging({}))
  assert.equal(readPaging({ page: '2' }).skip, 50)
})

test('search text is matched literally, not as a regular expression', () => {
  const pattern = new RegExp(escapeRegex('C++ (.*)'), 'i')
  assert.ok(pattern.test('Laptop C++ (.*) kit'))
  assert.ok(!pattern.test('Cxx anything'))
})
