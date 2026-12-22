import { test } from 'node:test'
import assert from 'node:assert/strict'

import { cleanContact, phoneProblem } from '../src/services/contactRules.js'

test('phoneProblem accepts common formats and refuses the rest', () => {
  for (const ok of ['+91 98450 12345', '080-2345 6789', '(020) 7946 0958', '9845012345', '']) {
    assert.equal(phoneProblem(ok), null, ok)
  }
  for (const bad of ['call me', '12', '+91 98450 12345 ext 4', '98450123451234567890123']) {
    assert.ok(phoneProblem(bad), bad)
  }
})

test('cleanContact keeps only the fields sent, trimmed', () => {
  assert.deepEqual(cleanContact({ phone: ' +91 98450 12345 ' }), {
    value: { phone: '+91 98450 12345' },
    problem: null,
  })
  assert.deepEqual(cleanContact({ address: '  12 MG Road, Bengaluru ' }).value, { address: '12 MG Road, Bengaluru' })
  assert.deepEqual(cleanContact({}).value, {})
})

test('cleanContact: empty strings clear a value', () => {
  assert.deepEqual(cleanContact({ phone: '', address: '' }).value, { phone: '', address: '' })
  assert.deepEqual(cleanContact({ emergencyContact: null }).value, {
    emergencyContact: { name: '', relationship: '', phone: '' },
  })
})

test('cleanContact: the emergency contact needs a name and a phone together', () => {
  const ok = cleanContact({ emergencyContact: { name: 'Meera Rao', relationship: 'Sister', phone: '+91 99000 11111' } })
  assert.equal(ok.problem, null)
  assert.equal(ok.value.emergencyContact.relationship, 'Sister')

  assert.match(cleanContact({ emergencyContact: { name: 'Meera Rao' } }).problem, /both a name and a phone/)
  assert.match(cleanContact({ emergencyContact: { phone: '+91 99000 11111' } }).problem, /both a name and a phone/)
  assert.match(cleanContact({ emergencyContact: { name: 'Meera', phone: 'soon' } }).problem, /emergency contact’s phone/)
  assert.match(cleanContact({ emergencyContact: 'Meera' }).problem, /name, relationship and phone/)
})

test('cleanContact: length limits', () => {
  assert.match(cleanContact({ address: 'x'.repeat(301) }).problem, /at most 300/)
  assert.match(cleanContact({ emergencyContact: { name: 'x'.repeat(81), phone: '9845012345' } }).problem, /at most 80/)
})
