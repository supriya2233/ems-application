import { useId, useState } from 'react'
import { Save } from 'lucide-react'

import Modal from '../common/Modal'
import Button from '../common/Button'
import { useToast } from '../common/feedbackContext'
import { updateContactDetails } from '../../services/employeeService'

/*
 * Phone, address and emergency contact: details a person keeps up to
 * date themselves (My space). The server checks them again
 * (backend/src/services/contactRules.js).
 */
const fromEmployee = (employee) => ({
  phone: employee.phone || '',
  address: employee.address || '',
  emergencyName: employee.emergencyContact?.name || '',
  emergencyRelationship: employee.emergencyContact?.relationship || '',
  emergencyPhone: employee.emergencyContact?.phone || '',
})

function ContactDetailsModal({ employee, onClose, onSaved }) {
  const id = useId()
  const toast = useToast()
  const [values, setValues] = useState(() => fromEmployee(employee))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { message } = await updateContactDetails(employee.employeeId, {
        phone: values.phone,
        address: values.address,
        emergencyContact: {
          name: values.emergencyName,
          relationship: values.emergencyRelationship,
          phone: values.emergencyPhone,
        },
      })
      toast.success(message || 'Contact details saved')
      onSaved?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Could not save your details')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Contact details" onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit} noValidate>
        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

        <div className="form-grid">
          <div className="form-group">
            <label htmlFor={`${id}-phone`}>Phone</label>
            <input id={`${id}-phone`} type="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} maxLength={20} placeholder="+91 98450 12345" />
          </div>

          <div className="form-group form-group-full">
            <label htmlFor={`${id}-address`}>Address</label>
            <textarea id={`${id}-address`} rows={3} autoComplete="street-address" value={values.address} onChange={set('address')} maxLength={300} />
          </div>

          <fieldset className="form-group-full contact-emergency">
            <legend>Emergency contact</legend>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor={`${id}-ec-name`}>Name</label>
                <input id={`${id}-ec-name`} value={values.emergencyName} onChange={set('emergencyName')} maxLength={80} />
              </div>
              <div className="form-group">
                <label htmlFor={`${id}-ec-relationship`}>Relationship</label>
                <input id={`${id}-ec-relationship`} value={values.emergencyRelationship} onChange={set('emergencyRelationship')} maxLength={40} placeholder="e.g. Sister" />
              </div>
              <div className="form-group">
                <label htmlFor={`${id}-ec-phone`}>Phone</label>
                <input id={`${id}-ec-phone`} type="tel" value={values.emergencyPhone} onChange={set('emergencyPhone')} maxLength={20} />
              </div>
            </div>
          </fieldset>
        </div>

        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} icon={<Save size={16} aria-hidden="true" />}>
            Save details
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export default ContactDetailsModal
