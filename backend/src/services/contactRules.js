/*
 * Contact details a person keeps up to date themselves (My space):
 * phone, address and an emergency contact. Pure, tested in
 * test/contactRules.test.js.
 *
 *   cleanContact({ phone: ' +91 98450 12345 ', address: '' })
 *   → { value: { phone: '+91 98450 12345', address: '' }, problem: null }
 */

export const OWN_CONTACT_FIELDS = ['phone', 'address', 'emergencyContact']
export const CONTACT_LIMITS = { phone: 20, address: 300, name: 80, relationship: 40 }

const PHONE = /^\+?[0-9(][0-9 ()-]{5,19}$/

const text = (value) => (value === undefined || value === null ? '' : String(value).trim())

export function phoneProblem(phone, label = 'Phone') {
  if (!phone) return null
  if (phone.length > CONTACT_LIMITS.phone || !PHONE.test(phone)) {
    return `${label} should be digits, with an optional leading + and spaces, brackets or dashes (e.g. +91 98450 12345).`
  }
  return null
}

/* Only the fields that were sent; empty strings clear a value. */
export function cleanContact(input = {}) {
  const value = {}

  if ('phone' in input) value.phone = text(input.phone)
  if ('address' in input) value.address = text(input.address)
  if ('emergencyContact' in input) {
    const raw = input.emergencyContact
    if (raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
      return { value: null, problem: 'The emergency contact should have a name, relationship and phone.' }
    }
    value.emergencyContact = {
      name: text(raw?.name),
      relationship: text(raw?.relationship),
      phone: text(raw?.phone),
    }
  }

  const problem =
    phoneProblem(value.phone) ||
    (value.address && value.address.length > CONTACT_LIMITS.address
      ? `The address can be at most ${CONTACT_LIMITS.address} characters.`
      : null) ||
    emergencyProblem(value.emergencyContact)

  return problem ? { value: null, problem } : { value, problem: null }
}

function emergencyProblem(contact) {
  if (!contact) return null
  const { name, relationship, phone } = contact
  if (name.length > CONTACT_LIMITS.name) return `The emergency contact’s name can be at most ${CONTACT_LIMITS.name} characters.`
  if (relationship.length > CONTACT_LIMITS.relationship) {
    return `The relationship can be at most ${CONTACT_LIMITS.relationship} characters.`
  }
  const filled = [name, phone].filter(Boolean).length
  if (filled === 1) return 'Give the emergency contact both a name and a phone number (or leave both empty).'
  return phoneProblem(phone, 'The emergency contact’s phone')
}
